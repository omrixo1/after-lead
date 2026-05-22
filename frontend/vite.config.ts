import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Un seul `frontend/.env` pour dev et build prod (pas de .env.production).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const apiUrl = env.VITE_API_URL?.trim()
  const apiProxyTarget = (
    apiUrl && /^https?:\/\//i.test(apiUrl)
      ? apiUrl
      : env.VITE_DEV_API_PROXY || 'http://localhost:5002'
  ).replace(/\/$/, '')

  return {
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      react: path.resolve(__dirname, 'node_modules/react'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
    },
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
  },
  server: {
    port: 3003,
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
        /** COD open-order hydration can legitimately exceed 60s on large catalogs. */
        timeout: 600_000,
        proxyTimeout: 600_000,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
  }
})
