// The SVG noise filter would otherwise be rasterised repeatedly as the prints
// swing in perspective. Share one lossless tile for this clothesline only.
export function preparePaperGrain(stage: HTMLElement, density: number) {
  let closed = false
  let url: string | undefined
  function clear() {
    if (closed) return
    closed = true
    stage.style.removeProperty('--line-grain')
    if (url) URL.revokeObjectURL(url)
  }

  async function prepare() {
    const css = getComputedStyle(stage).getPropertyValue('--stationery-grain').trim()
    const source = /^url\((["']?)(data:image\/svg\+xml[;,].*)\1\)$/.exec(css)?.[2]
    if (!source) return
    const grain = new Image()
    grain.src = source
    await grain.decode()
    if (closed) return
    const { naturalWidth: width, naturalHeight: height } = grain
    const tile = document.createElement('canvas')
    tile.width = Math.ceil(width * density)
    tile.height = Math.ceil(height * density)
    let png: Blob | null
    try {
      const ctx = tile.getContext('2d')
      if (!ctx) return
      ctx.drawImage(grain, 0, 0, tile.width, tile.height)
      png = await new Promise<Blob | null>((done) => tile.toBlob(done, 'image/png'))
    } finally {
      tile.width = tile.height = 0
    }
    if (closed || !png) return
    url = URL.createObjectURL(png)
    const image = new Image()
    image.src = url
    await image.decode()
    // Leave the original SVG in place until the new tile can paint.
    if (!closed)
      stage.style.setProperty('--line-grain', 'url("' + url + '") 0 0 / ' + width + 'px ' + height + 'px')
  }
  void prepare().catch(clear)
  return clear
}
