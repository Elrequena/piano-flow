import type { MidiNote } from './midi-note.ts'

export const DEFAULT_TEMPO = 120

export interface Song {
  name: string
  /** Total length in seconds (end of the last note at minimum). */
  duration: number
  /** Beats per minute. */
  tempo: number
  /** Notes sorted by start time. */
  notes: MidiNote[]
}

export class SongImportError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'SongImportError'
  }
}

export interface SongDraft {
  name: string
  tempo?: number
  duration?: number
  notes: MidiNote[]
}

/** Single entry point to build a valid Song, shared by every input format. */
export function createSong(draft: SongDraft): Song {
  if (draft.notes.length === 0) {
    throw new SongImportError('La canción no contiene notas.')
  }
  const notes = [...draft.notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch)
  const lastEnd = notes.reduce((end, note) => Math.max(end, note.start + note.duration), 0)
  const declared =
    draft.duration !== undefined && Number.isFinite(draft.duration) ? draft.duration : 0
  const tempo = draft.tempo !== undefined && draft.tempo > 0 ? draft.tempo : DEFAULT_TEMPO
  return { name: draft.name, duration: Math.max(lastEnd, declared), tempo, notes }
}
