import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { clampKeyboardRange } from '../src/models/app-settings.ts'
import {
  createDefaultSettings,
  normalizeSettings,
  SettingsLoadError,
} from '../src/services/settings-repository.ts'
import {
  LocalStorageSettingsRepository,
  SETTINGS_STORAGE_KEY,
} from '../src/storage/local-storage-settings.repository.ts'

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

describe('normalizeSettings', () => {
  it('returns defaults for non-object data', () => {
    assert.deepEqual(normalizeSettings(null), createDefaultSettings())
    assert.deepEqual(normalizeSettings('x'), createDefaultSettings())
  })

  it('uses five octaves from C2 by default', () => {
    assert.deepEqual(createDefaultSettings().keyboard, { firstOctave: 2, octaveCount: 5 })
  })

  it('keeps valid fields and replaces invalid ones individually', () => {
    const settings = normalizeSettings({
      playback: { fallSpeed: 1.5, rewindInterval: 'abc' },
      keyboard: { firstOctave: 3, octaveCount: 4 },
      octaveColors: { 4: '#ABCDEF', 5: 'red', x: '#000000' },
      notation: { type: 'solfege', showOctave: 'yes', customLabels: { 0: 'Uno', 1: '' } },
    })
    assert.equal(settings.playback.fallSpeed, 1.5)
    assert.equal(settings.playback.rewindInterval, 5)
    assert.deepEqual(settings.keyboard, { firstOctave: 3, octaveCount: 4 })
    assert.equal(settings.octaveColors[4], '#abcdef')
    assert.equal(settings.octaveColors[5], createDefaultSettings().octaveColors[5])
    assert.equal(settings.notation.type, 'solfege')
    assert.equal(settings.notation.showOctave, false)
    assert.equal(settings.notation.customLabels[0], 'Uno')
    assert.equal(settings.notation.customLabels[1], 'Do#')
  })

  it('validates the loop flag', () => {
    assert.equal(normalizeSettings({}).playback.loop, false)
    assert.equal(normalizeSettings({ playback: { loop: true } }).playback.loop, true)
    assert.equal(normalizeSettings({ playback: { loop: 'yes' } }).playback.loop, false)
  })

  it('clamps out-of-range values', () => {
    const settings = normalizeSettings({
      playback: { fallSpeed: 99 },
      keyboard: { firstOctave: 50, octaveCount: 99 },
    })
    assert.equal(settings.playback.fallSpeed, 3)
    assert.deepEqual(settings.keyboard, { firstOctave: 1, octaveCount: 8 })
  })

  it('clamps the keyboard range inside displayable octaves', () => {
    assert.deepEqual(clampKeyboardRange(8, 5), { firstOctave: 4, octaveCount: 5 })
    assert.deepEqual(clampKeyboardRange(-5, 1), { firstOctave: -1, octaveCount: 1 })
  })
})

describe('LocalStorageSettingsRepository', () => {
  it('returns defaults when nothing is stored', async () => {
    const repository = new LocalStorageSettingsRepository(() => fakeStorage())
    assert.deepEqual(await repository.load(), createDefaultSettings())
  })

  it('round-trips saved settings', async () => {
    const storage = fakeStorage()
    const repository = new LocalStorageSettingsRepository(() => storage)
    const settings = createDefaultSettings()
    settings.octaveColors[4] = '#ff0000'
    settings.notation.type = 'custom'
    await repository.save(settings)
    assert.deepEqual(await repository.load(), settings)
  })

  it('rejects corrupt data without overwriting it', async () => {
    const storage = fakeStorage({ [SETTINGS_STORAGE_KEY]: '{broken' })
    const repository = new LocalStorageSettingsRepository(() => storage)
    await assert.rejects(repository.load(), SettingsLoadError)
    assert.equal(storage.data.get(SETTINGS_STORAGE_KEY), '{broken')
  })

  it('rejects when storage is unavailable', async () => {
    const repository = new LocalStorageSettingsRepository(() => {
      throw new Error('blocked')
    })
    await assert.rejects(repository.load(), SettingsLoadError)
  })

  it('propagates write errors so the UI can report them', async () => {
    const repository = new LocalStorageSettingsRepository(() => ({
      getItem: () => null,
      setItem: () => {
        throw new Error('quota')
      },
    }))
    await assert.rejects(repository.save(createDefaultSettings()), /quota/)
  })
})
