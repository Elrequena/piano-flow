import type { CloudSession, CloudSessionFactory } from '../services/cloud-session.ts'
import { migrateSettings } from '../services/settings-migration.ts'
import type { SettingsRepository } from '../services/settings-repository.ts'
import { getFirebaseApp } from './firebase-app.ts'

export class FirestoreCloudSessionFactory implements CloudSessionFactory {
  readonly available: boolean
  private readonly localSettings: SettingsRepository

  constructor(localSettings: SettingsRepository) {
    this.localSettings = localSettings
    this.available = getFirebaseApp() !== null
  }

  async open(userId: string): Promise<CloudSession> {
    const app = getFirebaseApp()
    if (!app) throw new Error('La nube no está configurada.')

    // Firestore is a large dependency and only signed-in users need it: load it on demand.
    const [{ getFirestore }, { FirestoreLibraryService }, { FirestoreSettingsRepository }] =
      await Promise.all([
        import('firebase/firestore'),
        import('./firestore-library.service.ts'),
        import('./firestore-settings.repository.ts'),
      ])
    const db = getFirestore(app)

    const library = new FirestoreLibraryService(db, userId)
    await library.ensureReady()

    const settings = new FirestoreSettingsRepository(db, userId)
    const settingsMigration = await migrateSettings(this.localSettings, settings)
    return { library, settings, settingsMigration }
  }
}
