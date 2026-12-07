import type { Song } from '../models/song.ts'
import { SONG_JSON_VERSION } from '../services/json-parser.ts'
import { LibraryError, MAX_NAME_LENGTH } from '../services/library-service.ts'

/** Firestore rejects documents above 1 MiB (1,048,576 bytes). */
export const FIRESTORE_DOCUMENT_LIMIT = 1_048_576
/** Room for the document name, the wrapping field and Firestore's own overhead. */
const DOCUMENT_MARGIN = 4096

export const songEntryId = (songId: string): string => `song_${songId}`
export const directoryEntryId = (directoryId: string): string => `dir_${directoryId}`

export function normalizeName(raw: string): string {
  const name = raw.trim()
  if (!name) throw new LibraryError('invalid-name', 'El nombre no puede estar vacío.')
  if (name.length > MAX_NAME_LENGTH) {
    throw new LibraryError(
      'invalid-name',
      `El nombre no puede superar los ${MAX_NAME_LENGTH} caracteres.`,
    )
  }
  return name
}

const encoder = new TextEncoder()
const utf8Size = (text: string): number => encoder.encode(text).length

/** Size of a value as Firestore counts it (https://firebase.google.com/docs/firestore/storage-size). */
export function estimateValueSize(value: unknown): number {
  if (typeof value === 'string') return utf8Size(value) + 1
  if (typeof value === 'number') return 8
  if (typeof value === 'boolean' || value === null) return 1
  if (Array.isArray(value)) return value.reduce((sum, item) => sum + estimateValueSize(item), 0)
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).reduce(
      (sum, [key, item]) => sum + utf8Size(key) + 1 + estimateValueSize(item),
      0,
    )
  }
  return 0
}

export function assertContentFits(content: Record<string, unknown>): void {
  const size = estimateValueSize(content) + DOCUMENT_MARGIN
  if (size > FIRESTORE_DOCUMENT_LIMIT) {
    const kib = Math.ceil(size / 1024)
    throw new LibraryError(
      'too-large',
      `La canción es demasiado grande para la biblioteca (≈${kib} KiB; el máximo es 1024 KiB).`,
    )
  }
}

/** The JSON v1 song document stored in the library (the name lives on the song record). */
export function serializeSong(song: Song): Record<string, unknown> {
  return {
    version: SONG_JSON_VERSION,
    tempo: song.tempo,
    duration: song.duration,
    notes: song.notes.map((note) => ({
      pitch: note.pitch,
      start: note.start,
      duration: note.duration,
      velocity: note.velocity,
      channel: note.channel,
      track: note.track,
    })),
    ...(song.trackNames ? { trackNames: song.trackNames } : {}),
  }
}

interface FolderLike {
  id: string
  parentId: string | null
}

/** The folder itself plus everything nested below it. */
export function descendantIds(folders: readonly FolderLike[], folderId: string): Set<string> {
  const result = new Set([folderId])
  let grew = true
  while (grew) {
    grew = false
    for (const folder of folders) {
      if (folder.parentId !== null && result.has(folder.parentId) && !result.has(folder.id)) {
        result.add(folder.id)
        grew = true
      }
    }
  }
  return result
}

/** Splits an array into slices no longer than `size`. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const slices: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    slices.push(items.slice(index, index + size))
  }
  return slices
}
