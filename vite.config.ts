import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { connection } from './src/cloud/config.ts'
export default defineConfig(({ mode }) => {
  const config = mode === 'test' ? null : connection(loadEnv(mode, '.', 'VITE_'))
  console.log(config ? 'Childhood · 已启用云端档案' : 'Childhood · 未配置云端，使用本地演示库')
  return {
    build: { license: true },
    base: './',
    plugins: [react()],
    // Only the three validated public values may reach the client.
    envPrefix: [],
    define: { __CHILDHOOD_CLOUD__: JSON.stringify(config) },
  }
})
