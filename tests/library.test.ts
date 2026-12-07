import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  assertContentFits,
  chunk,
  descendantIds,
  directoryEntryId,
  estimateValueSize,
  normalizeName,
  serializeSong,
  songEntryId,
} from '../src/library/library-rules.ts'
import { createSong } from '../src/models/song.ts'
import { parseSongJson } from '../src/services/json-parser.ts'
import { LibraryError } from '../src/services/library-service.ts'
import type { AppSettings } from '../src/models/app-settings.ts'
import { migrateSettings, type RemoteSettingsStore } from '../src/services/settings-migration.ts'
import {
  createDefaultSettings,
  type SettingsRepository,
} from '../src/services/settings-repository.ts'

const note = (pitch: number, start: number) => ({
  pitch,
  start,
  duration: 0.5,
  velocity: 0.8,
  channel: 0,
  track: 0,
})

describe('serializeSong', () => {
  it('produces JSON v1 that the player parser reads back unchanged', () => {
    const song = createSong({ name: 'Demo', tempo: 96, notes: [note(64, 1), note(60, 0)] })
    const content = serializeSong(song)
    const parsed = parseSongJson(JSON.stringify(content), 'Demo')
    assert.deepEqual(parsed, song)
  })

  it('contains no nested arrays or undefined values (Firestore rejects both)', () => {
    const content = serializeSong(createSong({ name: 'x', notes: [note(60, 0)] }))
    assert.ok(!JSON.stringify(content).includes('[['))
    assert.deepEqual(JSON.parse(JSON.stringify(content)), content)
  })
})

describe('document size', () => {
  it('counts strings, numbers, booleans and nested values like Firestore', () => {
    assert.equal(estimateValueSize('abc'), 4)
    assert.equal(estimateValueSize(1.5), 8)
    assert.equal(estimateValueSize(true), 1)
    assert.equal(estimateValueSize({ a: 1 }), 2 + 8)
    assert.equal(estimateValueSize([1, 2]), 16)
  })

  it('accepts a normal song and rejects one above 1 MiB with a clear error', () => {
    const small = serializeSong(createSong({ name: 'x', notes: [note(60, 0)] }))
    assert.doesNotThrow(() => assertContentFits(small))

    const notes = Array.from({ length: 12_000 }, (_, index) => note(60 + (index % 12), index))
    const big = serializeSong(createSong({ name: 'x', notes }))
    assert.throws(
      () => assertContentFits(big),
      (error: unknown) => error instanceof LibraryError && error.code === 'too-large',
    )
  })
})

describe('names and ids', () => {
  it('trims names and rejects empty or oversized ones', () => {
    assert.equal(normalizeName('  Sonata  '), 'Sonata')
    assert.throws(() => normalizeName('   '), LibraryError)
    assert.throws(() => normalizeName('x'.repeat(121)), LibraryError)
  })

  it('builds deterministic entry ids so a reference cannot be duplicated', () => {
    assert.equal(songEntryId('abc'), 'song_abc')
    assert.equal(directoryEntryId('xyz'), 'dir_xyz')
  })
})

describe('descendantIds (cycle prevention)', () => {
  const folders = [
    { id: 'root', parentId: null },
    { id: 'a', parentId: 'root' },
    { id: 'b', parentId: 'a' },
    { id: 'c', parentId: 'b' },
    { id: 'd', parentId: 'root' },
  ]

  it('includes the folder itself and every nested folder', () => {
    assert.deepEqual([...descendantIds(folders, 'a')].sort(), ['a', 'b', 'c'])
  })

  it('does not include siblings or ancestors', () => {
    const ids = descendantIds(folders, 'b')
    assert.ok(!ids.has('a') && !ids.has('d') && !ids.has('root'))
  })

  it('terminates on a corrupt cyclic hierarchy', () => {
    const cyclic = [
      { id: 'x', parentId: 'y' },
      { id: 'y', parentId: 'x' },
    ]
    assert.deepEqual([...descendantIds(cyclic, 'x')].sort(), ['x', 'y'])
  })
})

describe('chunk', () => {
  it('splits into slices of at most the given size', () => {
    assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
    assert.deepEqual(chunk([], 3), [])
  })
})

class FakeLocal implements SettingsRepository {
  loads = 0
  saves = 0
  private readonly settings: AppSettings
  private readonly fail: boolean
  constructor(settings: AppSettings, fail = false) {
    this.settings = settings
    this.fail = fail
  }
  async load(): Promise<AppSettings> {
    this.loads++
    if (this.fail) throw new Error('local broken')
    return structuredClone(this.settings)
  }
  async save(): Promise<void> {
    this.saves++
  }
}

class FakeRemote implements RemoteSettingsStore {
  stored: AppSettings | null
  creates = 0
  saves = 0
  corruptReadBack = false
  failCreate = false
  constructor(stored: AppSettings | null = null) {
    this.stored = stored
  }
  async exists(): Promise<boolean> {
    return this.stored !== null
  }
  async load(): Promise<AppSettings> {
    if (this.corruptReadBack) return createDefaultSettings()
    return structuredClone(this.stored ?? createDefaultSettings())
  }
  async save(settings: AppSettings): Promise<void> {
    this.saves++
    this.stored = settings
  }
  async createIfMissing(settings: AppSettings): Promise<boolean> {
    this.creates++
    if (this.failCreate) throw new Error('network')
    if (this.stored) return false
    this.stored = structuredClone(settings)
    return true
  }
}

function customSettings(): AppSettings {
  const settings = createDefaultSettings()
  settings.playback.loop = true
  settings.playback.rewindInterval = 12
  settings.keyboard = { firstOctave: 3, octaveCount: 3 }
  return settings
}

describe('migrateSettings', () => {
  it('copies local settings the first time and keeps the local copy', async () => {
    const local = new FakeLocal(customSettings())
    const remote = new FakeRemote()
    const result = await migrateSettings(local, remote)
    assert.equal(result.status, 'migrated')
    assert.equal(remote.stored?.playback.rewindInterval, 12)
    assert.equal(local.saves, 0)
  })

  it('never overwrites settings that already exist remotely', async () => {
    const existing = createDefaultSettings()
    existing.playback.rewindInterval = 30
    const remote = new FakeRemote(existing)
    const local = new FakeLocal(customSettings())
    const result = await migrateSettings(local, remote)
    assert.equal(result.status, 'already-remote')
    assert.equal(remote.creates, 0)
    assert.equal(remote.stored?.playback.rewindInterval, 30)
  })

  it('is idempotent: running it repeatedly changes nothing after the first run', async () => {
    const local = new FakeLocal(customSettings())
    const remote = new FakeRemote()
    await migrateSettings(local, remote)
    const snapshot = JSON.stringify(remote.stored)
    for (let run = 0; run < 3; run++) {
      assert.equal((await migrateSettings(local, remote)).status, 'already-remote')
    }
    assert.equal(JSON.stringify(remote.stored), snapshot)
    assert.equal(remote.creates, 1)
  })

  it('treats a concurrent creation elsewhere as already migrated', async () => {
    const remote = new FakeRemote()
    remote.exists = async () => false
    remote.stored = createDefaultSettings()
    const result = await migrateSettings(new FakeLocal(customSettings()), remote)
    assert.equal(result.status, 'already-remote')
    assert.equal(remote.stored.playback.rewindInterval, 5)
  })

  it('reports failure, and can be retried, when the write fails', async () => {
    const remote = new FakeRemote()
    remote.failCreate = true
    const local = new FakeLocal(customSettings())
    assert.equal((await migrateSettings(local, remote)).status, 'failed')
    assert.equal(remote.stored, null)

    remote.failCreate = false
    assert.equal((await migrateSettings(local, remote)).status, 'migrated')
  })

  it('reports failure when the stored data does not read back identical', async () => {
    const remote = new FakeRemote()
    remote.corruptReadBack = true
    const result = await migrateSettings(new FakeLocal(customSettings()), remote)
    assert.equal(result.status, 'failed')
  })

  it('reports failure when the local settings cannot be read', async () => {
    const remote = new FakeRemote()
    const result = await migrateSettings(new FakeLocal(createDefaultSettings(), true), remote)
    assert.equal(result.status, 'failed')
    assert.equal(remote.creates, 0)
  })
})
