/** Déclarations pour dev-api-port.mjs (source unique du port API en dev). */
export declare const DEV_API_PORT: number
export declare const DEV_API_ORIGIN: string
export declare const TEST_SERVER_FLAG: string
export declare const TEST_API_PORT: number
export declare const TEST_API_ORIGIN: string
export declare const TEST_APP_PORT: number
export declare const TEST_ADMIN_PORT: number
export declare function isTestServer(env?: Record<string, string | undefined>): boolean
export declare function assertNotDevApi(label: string, value: string | number | undefined): void
export declare function assertLocalDatabase(label: string, value: string | undefined): void
