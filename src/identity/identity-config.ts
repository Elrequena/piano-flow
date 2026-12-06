export interface IdentityConfig {
  apiKey: string
  authDomain: string
  projectId: string
  appId: string
}

/** Reads the backend settings from the environment; null when any required value is missing. */
export function readIdentityConfig(env: ImportMetaEnv = import.meta.env): IdentityConfig | null {
  const config = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  }
  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) return null
  return config as IdentityConfig
}
