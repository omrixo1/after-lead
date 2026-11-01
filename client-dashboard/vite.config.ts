import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function fsExists(rel: string) {
  return fs.existsSync(path.resolve(__dirname, rel))
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const apiUrl = env.VITE_API_URL?.trim()
  const apiProxyTarget = (
    apiUrl && /^https?:\/\//i.test(apiUrl)
      ? apiUrl
      : env.VITE_DEV_API_PROXY || 'http://localhost:5001'
  ).replace(/\/$/, '')

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: [
        { find: '@', replacement: path.resolve(__dirname, './src') },
        { find: '@afterlead/ui', replacement: path.resolve(__dirname, '../packages/ui/src') },
        {
          find: '@afterlead/shared',
          replacement: path.resolve(__dirname, '../packages/shared/src/index.ts'),
        },
        {
          find: 'react',
          replacement: path.resolve(
            __dirname,
            fsExists('node_modules/react') ? 'node_modules/react' : '../node_modules/react',
          ),
        },
        {
          find: 'react-dom',
          replacement: path.resolve(
            __dirname,
            fsExists('node_modules/react-dom') ? 'node_modules/react-dom' : '../node_modules/react-dom',
          ),
        },
      ],
      dedupe: ['react', 'react-dom'],
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
      exclude: ['lucide-react'],
    },
    server: {
      port: 3004,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
          timeout: 600_000,
          proxyTimeout: 600_000,
          rewrite: (p) => p.replace(/^\/api/, ''),
        },
      },
    },
  }
})
