import type { MidiNote } from '../models/midi-note.ts'
import { createSong, SongImportError, type HandTracks, type Song } from '../models/song.ts'

export const SONG_JSON_VERSION = 1

type JsonRecord = Record<string, unknown>

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isNonNegativeInteger(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0
}

/** Parses and validates the versioned JSON song format. */
export function parseSongJson(text: string, fallbackName: string): Song {
  const data = readJson(text)
  if (!isRecord(data)) {
    throw new SongImportError('El JSON debe ser un objeto con los campos "version" y "notes".')
  }
  if (data.version !== SONG_JSON_VERSION) {
    throw new SongImportError(
      `Versión de formato no soportada (${String(data.version)}). Se esperaba "version": ${SONG_JSON_VERSION}.`,
    )
  }
  if (!Array.isArray(data.notes)) {
    throw new SongImportError('El JSON debe incluir una lista "notes".')
  }
  const notes = data.notes.map((raw, index) => parseNote(raw, index))

  return createSong({
    name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : fallbackName,
    tempo: isFiniteNumber(data.tempo) ? data.tempo : undefined,
    duration: isFiniteNumber(data.duration) ? data.duration : undefined,
    notes,
    trackNames: parseTrackNames(data.trackNames),
    hands: parseHands(data.hands),
  })
}

/** Optional field: ignored when malformed. */
function parseTrackNames(raw: unknown): Record<number, string> | undefined {
  if (!isRecord(raw)) return undefined
  const names: Record<number, string> = {}
  for (const [key, value] of Object.entries(raw)) {
    const index = Number(key)
    if (isNonNegativeInteger(index) && typeof value === 'string') names[index] = value
  }
  return Object.keys(names).length > 0 ? names : undefined
}

/** Legacy optional field (songs saved before track names): anything malformed or incomplete is ignored, never an import error. */
function parseHands(raw: unknown): HandTracks | undefined {
  if (!isRecord(raw) || !Array.isArray(raw.right) || !Array.isArray(raw.left)) return undefined
  const { right, left } = raw
  if (right.length === 0 || left.length === 0) return undefined
  if (![...right, ...left].every(isNonNegativeInteger)) return undefined
  if (right.some((track) => left.includes(track))) return undefined
  return { right: [...(right as number[])], left: [...(left as number[])] }
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (cause) {
    throw new SongImportError('El archivo no contiene JSON válido.', { cause })
  }
}

function parseNote(raw: unknown, index: number): MidiNote {
  const where = `Nota ${index + 1}`
  if (!isRecord(raw)) throw new SongImportError(`${where}: debe ser un objeto.`)

  const { pitch, start, duration, velocity = 0.8, channel = 0, track = 0 } = raw
  if (!Number.isInteger(pitch) || (pitch as number) < 0 || (pitch as number) > 127) {
    throw new SongImportError(`${where}: "pitch" debe ser un entero entre 0 y 127.`)
  }
  if (!isFiniteNumber(start) || start < 0) {
    throw new SongImportError(`${where}: "start" debe ser un número en segundos mayor o igual a 0.`)
  }
  if (!isFiniteNumber(duration) || duration <= 0) {
    throw new SongImportError(`${where}: "duration" debe ser un número en segundos mayor que 0.`)
  }
  if (!isFiniteNumber(velocity) || velocity < 0 || velocity > 1) {
    throw new SongImportError(`${where}: "velocity" debe estar entre 0 y 1.`)
  }
  if (!isNonNegativeInteger(channel) || !isNonNegativeInteger(track)) {
    throw new SongImportError(
      `${where}: "channel" y "track" deben ser enteros mayores o iguales a 0.`,
    )
  }
  return { pitch: pitch as number, start, duration, velocity, channel, track }
}
