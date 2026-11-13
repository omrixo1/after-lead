import Constants from 'expo-constants'

import { checkRuntimeEnv, parseApiUrl, parseAppEnv, type AppEnv, type EnvCheck } from './env-guard'

type Extra = { appEnv?: string; apiUrl?: string }

const extra = (Constants.expoConfig?.extra ?? {}) as Extra

export const appEnv: AppEnv | null = parseAppEnv(extra.appEnv)
export const apiUrl: string = extra.apiUrl ?? ''
export const apiHost: string = parseApiUrl(apiUrl)?.host ?? ''

export const envCheck: EnvCheck = checkRuntimeEnv({
  appEnv: extra.appEnv,
  apiUrl,
  isDebugBuild: __DEV__,
})
