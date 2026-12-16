import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { connection } from './src/cloud/config.ts'
export default defineConfig(({ mode }) => {
  const config = mode === 'test' ? null : connection(loadEnv(mode, '.', 'VITE_'))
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
                      name: 'arrival',
                      test: /src[\\/](?:cloud[\\/](?:arrival|settings|catalog|environment)|seed)\.ts$/,
                    },
                  ]
                : []),
              // Give React one stable URL across editions. Shared line icons
              // would otherwise arrive individually on a cold deep link.
              { name: 'runtime', test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ },
              { name: 'pencil', test: /node_modules[\\/]lucide-react[\\/]/, minShareCount: 2 },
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
        transformIndexHtml(_html, { bundle }) {
          // Only the opening visit needs the long scroll and its timeline.
          // Begin these requests with the shell instead of waiting for React.
          const chunks = Object.values(bundle ?? {})
          const arrival = config && chunks.find((item) => item.type === 'chunk' && item.name === 'arrival')
          const scripts = chunks
            .filter((item) => item.type === 'chunk' && ['Home', 'gsap'].includes(item.name))
            .map((item) => './' + item.fileName)
          if (!scripts.length) return []
          return [
            ...(arrival
              ? [
                  {
                    tag: 'script',
                    injectTo: 'head-prepend' as const,
                    attrs: {
                      type: 'module',
                      async: true,
                      crossorigin: 'anonymous',
                      src: './' + arrival.fileName,
                    },
                  },
                ]
              : []),
            {
              tag: 'script',
              injectTo: 'head',
              children: `if(!location.hash||location.hash==='#/'){for(const file of ${JSON.stringify(scripts)}){const link=document.createElement('link');link.rel='modulepreload';link.crossOrigin='anonymous';link.href=file;document.head.append(link)}}`,
            },
          ]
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
