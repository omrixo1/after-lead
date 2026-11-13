import type { ConfigContext, ExpoConfig } from 'expo/config'

import { assertBuildEnv, type AppEnv } from './src/config/env-guard.ts'

const DEFAULT_API_URL: Record<AppEnv, string | undefined> = {
  // Android emulator → host Mac review API (`npm run test-server:api`, demo tenant).
  development: 'http://10.0.2.2:5099',
  review: undefined,
  production: 'https://api.afterlead.io',
}

/** EAS project @omrixo/afterlead-ops (not a secret). */
const EAS_PROJECT_ID = '7979ffbe-2e15-4be0-a755-30881eda40d6'

const VARIANT: Record<AppEnv, { name: string; package: string }> = {
  development: { name: 'AL Ops (Dev)', package: 'io.afterlead.ops.dev' },
  review: { name: 'AL Ops (Review)', package: 'io.afterlead.ops.review' },
  production: { name: 'After Lead Ops', package: 'io.afterlead.ops' },
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const rawEnv = process.env.APP_ENV ?? 'development'
  const apiUrl = process.env.OPS_API_URL ?? DEFAULT_API_URL[rawEnv as AppEnv]
  const appEnv = assertBuildEnv(rawEnv, apiUrl)
  const variant = VARIANT[appEnv]

  return {
    ...config,
    name: variant.name,
    slug: 'afterlead-ops',
    owner: 'omrixo',
    scheme: 'afterlead-ops',
    version: '0.1.0',
    orientation: 'portrait',
    icon: './assets/icon.png',
    platforms: ['android'],
    android: {
      package: variant.package,
      adaptiveIcon: {
        backgroundColor: '#E6F4FE',
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
      blockedPermissions: ['android.permission.RECORD_AUDIO'],
    },
    runtimeVersion: { policy: 'appVersion' },
    updates: { url: `https://u.expo.dev/${EAS_PROJECT_ID}` },
    plugins: [
      'expo-router',
      'expo-status-bar',
      ['expo-camera', { cameraPermission: 'Scan barcodes with the camera.', recordAudioAndroid: false }],
    ],
    experiments: { typedRoutes: false },
    extra: {
      appEnv,
      apiUrl,
      eas: { projectId: EAS_PROJECT_ID },
    },
  }
}
