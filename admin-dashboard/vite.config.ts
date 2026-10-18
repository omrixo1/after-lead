import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { DEV_API_ORIGIN } from '../dev-api-port.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const srcDir = path.resolve(__dirname, 'src')

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const viteEnv = loadEnv(mode, process.cwd(), 'VITE_')
  const port = Number(env.PORT) || 3005
  const apiUrl = viteEnv.VITE_API_URL?.trim()
  const apiProxyTarget = (
    apiUrl && /^https?:\/\//i.test(apiUrl) ? apiUrl : viteEnv.VITE_DEV_API_PROXY || DEV_API_ORIGIN
  ).replace(/\/$/, '')

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      tsconfigPaths: true,
      alias: [{ find: '@', replacement: srcDir }],
    },
    server: {
      port,
      strictPort: true,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api/, ''),
        },
      },
    },
    preview: {
      port,
      strictPort: true,
    },
  }
})
