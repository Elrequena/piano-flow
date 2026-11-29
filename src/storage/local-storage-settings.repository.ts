import type { AppSettings } from '../models/app-settings.ts'
import {
  createDefaultSettings,
  normalizeSettings,
  SettingsLoadError,
  type SettingsRepository,
} from '../services/settings-repository.ts'

export const SETTINGS_STORAGE_KEY = 'piano-flow:settings'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export class LocalStorageSettingsRepository implements SettingsRepository {
  private readonly getStorage: () => StorageLike

  /** Storage is resolved lazily because merely touching `localStorage` can throw. */
  constructor(getStorage: () => StorageLike = () => localStorage) {
    this.getStorage = getStorage
  }

  async load(): Promise<AppSettings> {
    let stored: string | null
    try {
      stored = this.getStorage().getItem(SETTINGS_STORAGE_KEY)
    } catch (cause) {
      throw new SettingsLoadError('No se pudo acceder al almacenamiento local.', { cause })
    }
    if (stored === null) return createDefaultSettings()

    try {
      return normalizeSettings(JSON.parse(stored))
    } catch (cause) {
      throw new SettingsLoadError('Las preferencias guardadas están dañadas.', { cause })
    }
  }

  async save(settings: AppSettings): Promise<void> {
    this.getStorage().setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
  }
}
