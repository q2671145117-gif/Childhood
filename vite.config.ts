import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { connection } from './src/cloud/config.ts'
import { archiveRequest, readingRegion, settingsRequest } from './src/cloud/requests.ts'
import { adminRoom, roomPlan, separateEntry } from './src/roomPlan.ts'

export default defineConfig(({ mode }) => {
  const connected = mode === 'test' ? null : connection(loadEnv(mode, '.', 'VITE_'))
  const config = connected && {
    ...connected,
    region: readingRegion(connected, process.env.GITHUB_REPOSITORY),
  }
  console.log(config ? 'Childhood · 已启用云端档案' : 'Childhood · 未配置云端，使用本地演示库')
  return {
    build: {
      license: true,
      rolldownOptions: {
        output: {
          codeSplitting: {
            includeDependenciesRecursively: false,
            groups: [
              ...(config
                ? [
                    {
                      // Keep the independent early reader free of React and reuse
                      // its connection for the tiny shared Vite preload helper.
                      name: 'arrival',
                      test: /src[\\/](?:cloud[\\/](?:arrival|settings|catalog|environment|requests|firstCover)|seed|network|roomPlan|cue|mix|overlay)\.ts$|vite[\\/]preload-helper/,
                    },
                  ]
                : []),
              // Give React one stable URL across editions. Shared line icons
              // would otherwise arrive individually on a cold deep link.
              { name: 'runtime', test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ },
              {
                name: 'pencil',
                test: /node_modules[\\/]lucide-react[\\/]|src[\\/](?:Proof\.tsx|useApproach\.ts|useAdjacent\.ts)$/,
                minShareCount: 2,
              },
              {
                name: 'framing',
                test: /src[\\/](?:GalleryPrint|useTrack|ExhibitTools|galleryPrint|exhibitTools)\.(?:tsx?|css)$/,
              },
            ],
          },
        },
      },
    },
    base: './',
    plugins: [
      react(),
      {
        name: 'prepare-opening',
        apply: 'build',
        transformIndexHtml: {
          order: 'post',
          handler(html, { bundle }) {
            if (!bundle) return html
            const chunks = Object.values(bundle).filter((item) => item.type === 'chunk')
            const initial = chunks.find((item) => item.isEntry && item.facadeModuleId?.endsWith('index.html'))
            const arrival = config && chunks.find((item) => item.name === 'arrival')
            const byName = new Map(chunks.map((chunk) => [chunk.name, chunk]))
            const files = new Set<string>()
            function collect(file: string, set: Set<string>) {
              if (set.has(file)) return
              const chunk = bundle?.[file]
              if (!chunk || chunk.type !== 'chunk') return
              set.add(file)
              for (const dependency of chunk.imports) collect(dependency, set)
              for (const css of chunk.viteMetadata?.importedCss ?? []) set.add(css)
            }
            // Only static dependencies of the requested room, never the
            // drawers, props, viewers or other chapters behind an interaction.
            const shell = new Set<string>()
            if (initial) collect(initial.fileName, shell)
            const entryPoints: Array<readonly [RegExp, string]> = [...roomPlan, [/^$/, 'homeMotion']]
            if (config) entryPoints.push([adminRoom, 'client'] as const)
            const plan = entryPoints.map(([pattern, name]) => {
              const room = byName.get(name)
              const assets = new Set<string>()
              if (room) collect(room.fileName, assets)
              const required = [...assets].filter((file) => !shell.has(file))
              required.forEach((file) => files.add(file))
              return [pattern.source, required, name === 'homeMotion'] as const
            })
            const keys = [...files]
            const routes = plan.map(([source, names, motion]) => [
              source,
              names.map((file) => keys.indexOf(file)),
              ...(motion ? [1] : []),
            ])
            // All inline values come from the build, never from page content.
            const json = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c')
            const reads =
              config && arrival
                ? `
                if (!new RegExp(${json(separateEntry.source)}).test(path)) {
                  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
                    document.currentScript.reads = ${json([
                      archiveRequest(config.archive, config.region),
                      settingsRequest(config),
                    ])}.map(([url,init,timeout]) => {
                      const request = fetch(url, {...init,signal:AbortSignal.timeout(timeout)})
                      request.catch(() => {})
                      return request
                    })
                  }
                  import(${json('./' + arrival.fileName)}).catch(() => {})
                }`
                : ''
            // On a fresh connected home visit, reserve the first round trip
            // for navigation and the two public reads. The app imports Home
            // when the runtime lands, then the timeline after the first photo decodes.
            // Deep links, restored scroll positions and demos start immediately.
            const warm = reads ? 'if (path || history.state?.y)' : ''
            const script = `<script id="first-light">{
              const path = location.hash.replace(/^#\\//,'')
              ${reads}
              ${warm} {
                const files = ${json(keys)}, wanted = new Set()
                for (const [pattern,ids,motion] of ${json(routes)}) {
                  if (motion && !matchMedia('(prefers-reduced-motion: no-preference)').matches) continue
                  if (new RegExp(pattern).test(path)) for (const id of ids) wanted.add(files[id])
                }
                for (const file of wanted) {
                  const link = document.createElement('link')
                  if (file.endsWith('.css')) {
                    link.rel = 'preload'
                    link.as = 'style'
                  } else link.rel = 'modulepreload'
                  link.crossOrigin = 'anonymous'
                  link.href = './' + file
                  document.head.append(link)
                }
              }
            }</script>`.replace(/\n +/g, '\n')
            // The opening drawing is in the document. Avoid blocking its first
            // paint on a trip for the shell stylesheet, without changing the
            // cascade. Its emitted font URLs are relative to the CSS file.
            for (const file of initial?.viteMetadata?.importedCss ?? []) {
              const css = bundle[file]
              if (css?.type !== 'asset' || typeof css.source !== 'string') continue
              const prefix = './' + file.slice(0, file.lastIndexOf('/') + 1)
              const style = css.source.replaceAll('url(./', 'url(' + prefix)
              html = html.replace(
                `<link rel="stylesheet" crossorigin href="./${file}">`,
                () => '<style>' + style + '</style>',
              )
            }
            return html.replace(/<meta name="viewport"[^>]*>/, (tag) => tag + '\n    ' + script)
          },
        },
      },
      {
        name: 'connect-public-archive',
        transformIndexHtml() {
          if (!config) return []
          const origins = new Set([new URL(config.archive).origin, new URL(config.url).origin])
          return [...origins].map((href) => ({
            tag: 'link',
            attrs: { rel: 'preconnect', href, crossorigin: 'anonymous' },
            injectTo: 'head-prepend' as const,
          }))
        },
      },
    ],
    // Only the three validated public values may reach the client.
    envPrefix: [],
    define: { __CHILDHOOD_CLOUD__: JSON.stringify(config) },
  }
})
