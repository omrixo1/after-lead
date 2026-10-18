import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const dashboardProxyTarget = (
    env.VITE_DASHBOARD_API_URL?.trim() || 'http://localhost:3003'
  ).replace(/\/$/, '')
  const apiProxyTarget = (
    env.VITE_API_URL?.trim() || 'http://localhost:5001'
  ).replace(/\/$/, '')

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: 3005,
      proxy: {
        '/mock-api': {
          target: dashboardProxyTarget,
          changeOrigin: true,
        },
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api/, ''),
        },
      },
    },
  }
})
