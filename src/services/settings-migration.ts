import type { AppSettings } from '../models/app-settings.ts'
import { normalizeSettings, type SettingsRepository } from './settings-repository.ts'

/** Remote settings store: a repository that can also tell whether data already exists. */
export interface RemoteSettingsStore extends SettingsRepository {
  exists(): Promise<boolean>
  /** Writes only if nothing is stored yet. Returns false when data was already there. */
  createIfMissing(settings: AppSettings): Promise<boolean>
}

export type SettingsMigrationResult =
  { status: 'already-remote' } | { status: 'migrated' } | { status: 'failed'; error: unknown }

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value)
}

export function settingsEqual(a: AppSettings, b: AppSettings): boolean {
  return stableStringify(normalizeSettings(a)) === stableStringify(normalizeSettings(b))
}

/**
 * Copies the local settings to the remote store the first time a user signs in.
 * Never overwrites remote data and never touches the local copy, so a failure leaves
 * everything as it was and the next sign-in simply tries again.
 */
export async function migrateSettings(
  local: SettingsRepository,
  remote: RemoteSettingsStore,
): Promise<SettingsMigrationResult> {
  try {
    if (await remote.exists()) return { status: 'already-remote' }
    const settings = await local.load()
    const created = await remote.createIfMissing(settings)
    if (!created) return { status: 'already-remote' }
    // Only report success once what was stored reads back identical.
    if (!settingsEqual(await remote.load(), settings)) {
      throw new Error('Los ajustes guardados no coinciden con los locales.')
    }
    return { status: 'migrated' }
  } catch (error) {
    return { status: 'failed', error }
  }
}
