import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import {
  DEV_API_ORIGIN,
  TEST_ADMIN_PORT,
  TEST_API_ORIGIN,
  assertNotDevApi,
  isTestServer,
} from '../dev-api-port.mjs'

function fsExists(rel: string) {
  return fs.existsSync(path.resolve(__dirname, rel))
}

// Proxy dev : uniquement DEV_API_ORIGIN (VITE_API_URL ne sert qu’au build prod via Docker).
// Serveur de test (`npm run test-server:admin`) : uniquement TEST_API_ORIGIN, jamais le port dev.
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const testServer = isTestServer()
  if (testServer) {
    assertNotDevApi('TEST_API_PORT', TEST_API_ORIGIN)
    assertNotDevApi('VITE_API_URL', env.VITE_API_URL?.trim())
  } else if (command === 'serve' && env.VITE_API_URL?.trim()) {
    console.warn('[vite] VITE_API_URL is ignored by the dev proxy; remove it from admin-dashboard/.env.')
  }
  const apiProxyTarget = testServer ? TEST_API_ORIGIN : DEV_API_ORIGIN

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
      port: testServer ? TEST_ADMIN_PORT : 3004,
      /** Fail loudly if the port is taken — never steal merchant-app's 3003 or drift. */
      strictPort: true,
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
