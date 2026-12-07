import { doc, getDoc, runTransaction, setDoc, type Firestore } from 'firebase/firestore'
import type { AppSettings } from '../models/app-settings.ts'
import type { RemoteSettingsStore } from '../services/settings-migration.ts'
import {
  createDefaultSettings,
  normalizeSettings,
  SettingsLoadError,
} from '../services/settings-repository.ts'

/** users/{userId}/apps/piano-flow/settings/default */
export class FirestoreSettingsRepository implements RemoteSettingsStore {
  private readonly db: Firestore
  private readonly userId: string

  constructor(db: Firestore, userId: string) {
    this.db = db
    this.userId = userId
  }

  private get ref() {
    return doc(this.db, 'users', this.userId, 'apps', 'piano-flow', 'settings', 'default')
  }

  async exists(): Promise<boolean> {
    return (await getDoc(this.ref)).exists()
  }

  async load(): Promise<AppSettings> {
    let data: unknown
    try {
      const snapshot = await getDoc(this.ref)
      if (!snapshot.exists()) return createDefaultSettings()
      data = snapshot.data()
    } catch (cause) {
      throw new SettingsLoadError('No se pudieron leer tus ajustes de la nube.', { cause })
    }
    return normalizeSettings(data)
  }

  /** Merges, so fields this app version does not know about are preserved. */
  async save(settings: AppSettings): Promise<void> {
    await setDoc(this.ref, settings, { merge: true })
  }

  async createIfMissing(settings: AppSettings): Promise<boolean> {
    return runTransaction(this.db, async (transaction) => {
      if ((await transaction.get(this.ref)).exists()) return false
      transaction.set(this.ref, settings)
      return true
    })
  }
}
