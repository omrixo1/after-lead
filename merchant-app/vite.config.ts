import fs from 'node:fs/promises'
import path from 'node:path'
import zlib from 'node:zlib'
import { promisify } from 'node:util'
import { defineConfig, loadEnv, type Plugin } from 'vite'
/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import viteCompression from 'vite-plugin-compression'
import {
  DEV_API_ORIGIN,
  TEST_API_ORIGIN,
  TEST_APP_PORT,
  assertNotDevApi,
  isTestServer,
} from '../dev-api-port.mjs'

const brotliCompress = promisify(zlib.brotliCompress)
const STATIC_ASSET_RE = /\.(js|mjs|css|html|json|svg)$/i

function brotliStaticAssetsPlugin(): Plugin {
  return {
    name: 'brotli-static-assets',
    apply: 'build',
    enforce: 'post',
    async closeBundle() {
      const outDir = path.resolve(__dirname, 'dist')
      const queue = [outDir]

      while (queue.length > 0) {
        const dir = queue.pop()!
        const entries = await fs.readdir(dir, { withFileTypes: true })
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name)
          if (entry.isDirectory()) {
            queue.push(fullPath)
            continue
          }
          if (!STATIC_ASSET_RE.test(entry.name) || entry.name.endsWith('.br') || entry.name.endsWith('.gz')) {
            continue
          }
          const source = await fs.readFile(fullPath)
          if (source.byteLength < 1025) continue
          const compressed = await brotliCompress(source, {
            params: {
              [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY,
            },
          })
          await fs.writeFile(`${fullPath}.br`, compressed)
        }
      }
    },
  }
}

// Proxy dev : uniquement DEV_API_ORIGIN (VITE_API_URL ne sert qu’au build prod via Docker).
// Serveur de test (`npm run test-server:app`) : uniquement TEST_API_ORIGIN, jamais le port dev.
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const testServer = isTestServer()
  if (testServer) {
    assertNotDevApi('TEST_API_PORT', TEST_API_ORIGIN)
    assertNotDevApi('VITE_API_URL', env.VITE_API_URL?.trim())
  } else if (command === 'serve' && env.VITE_API_URL?.trim()) {
    console.warn('[vite] VITE_API_URL is ignored by the dev proxy; remove it from merchant-app/.env.')
  }
  const apiProxyTarget = testServer ? TEST_API_ORIGIN : DEV_API_ORIGIN

  const productionCompression =
    mode === 'production'
      ? [viteCompression({ algorithm: 'gzip' }), brotliStaticAssetsPlugin()]
      : []

  return {
  plugins: [react(), tailwindcss(), ...productionCompression],
  define: {
    'process.env.NODE_ENV': JSON.stringify(mode === 'production' ? 'production' : 'development'),
    // Persist buster + query-key scope: unique per build so a deploy never reuses stale cached config.
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(
      env.VITE_APP_VERSION?.trim() || (command === 'build' ? `b${Date.now().toString(36)}` : 'dev'),
    ),
    // Compile-time constant: when off, the 2D/3D designer (konva / three.js) is tree-shaken out.
    'import.meta.env.VITE_WMS_VISUAL_DESIGNER': JSON.stringify(
      env.VITE_WMS_VISUAL_DESIGNER === 'true' ? 'true' : 'false',
    ),
  },
  resolve: {
    // npm workspaces hoist deps to repo root — do not point at merchant-app/node_modules.
    alias: [
      { find: '@', replacement: path.resolve(__dirname, './src') },
      { find: '@afterlead/ui', replacement: path.resolve(__dirname, '../packages/ui/src') },
      // Source TS en dev/build Vite — évite le dist CJS (named exports cassés).
      {
        find: '@afterlead/shared',
        replacement: path.resolve(__dirname, '../packages/shared/src/index.ts'),
      },
      { find: 'react', replacement: path.resolve(__dirname, '../node_modules/react') },
      { find: 'react-dom', replacement: path.resolve(__dirname, '../node_modules/react-dom') },
      ...(mode === 'production'
        ? ([
            {
              find: /^react-router$/,
              replacement: path.resolve(
                __dirname,
                '../node_modules/react-router/dist/production/index.mjs',
              ),
            },
            {
              find: /^react-router\/dom$/,
              replacement: path.resolve(
                __dirname,
                '../node_modules/react-router/dist/production/dom-export.mjs',
              ),
            },
          ] as const)
        : []),
    ],
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    // Prébundle lucide en dev : évite des dizaines de requêtes modules au cold start
    // (le tree-shake prod reste géré par Rollup sur les imports nommés).
    include: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'react-dom/client',
      '@tanstack/react-query',
      'react-router',
      'react-router/dom',
      'lucide-react',
    ],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
  },
  server: {
    port: testServer ? TEST_APP_PORT : 3003,
    /** Fail loudly if the port is taken — never drift to 3004/3005. */
    strictPort: true,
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
