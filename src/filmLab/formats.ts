export const photos =
  'image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.avif,.heic,.heif'
export const videos = 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov'
export const mixed = videos + ',' + photos

// A hint for the picker only. The splice editor verifies the raster
// signature and decodes each item before accepting the batch.
export function suggestsPhoto(file: File) {
  const ext = /\.[^.]+$/.exec(file.name)?.[0].toLowerCase()
  return photos.split(',').some((hint) => hint === file.type || hint === ext)
}
