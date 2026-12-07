import { getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import { readIdentityConfig } from '../identity/identity-config.ts'

/** Single Firebase app shared by every cloud service; null when not configured. */
export function getFirebaseApp(): FirebaseApp | null {
  const existing = getApps()[0]
  if (existing) return existing
  const config = readIdentityConfig()
  return config ? initializeApp(config) : null
}
