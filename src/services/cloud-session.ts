import type { LibraryService } from './library-service.ts'
import type { SettingsMigrationResult } from './settings-migration.ts'
import type { SettingsRepository } from './settings-repository.ts'

/** Everything that depends on a signed-in user. */
export interface CloudSession {
  library: LibraryService
  /** Remote settings; only meant to replace the local ones when migration did not fail. */
  settings: SettingsRepository
  settingsMigration: SettingsMigrationResult
}

export interface CloudSessionFactory {
  /** False when the backend is not configured. */
  readonly available: boolean
  /** Prepares the user's library structure and migrates local settings. */
  open(userId: string): Promise<CloudSession>
}
