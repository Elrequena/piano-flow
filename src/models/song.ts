import { detectHandsFromNotes } from '../services/hand-detection.ts'
import type { MidiNote } from './midi-note.ts'

export const DEFAULT_TEMPO = 120

/** Indexes (`MidiNote.track`) of the tracks identified as each hand. */
export interface HandTracks {
  right: number[]
  left: number[]
}

export interface Song {
  name: string
  /** Total length in seconds (end of the last note at minimum). */
  duration: number
  /** Beats per minute. */
  tempo: number
  /** Notes sorted by start time. */
  notes: MidiNote[]
  /** Names of the tracks that have notes (track index -> name), as read from the file. */
  trackNames?: Record<number, string>
  /** Derived from `trackNames` by createSong; present only when both hands are reliable. */
  hands?: HandTracks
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
  trackNames?: Record<number, string>
  /** Only used when a stored song predates `trackNames`; otherwise hands are recomputed. */
  hands?: HandTracks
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
  const song: Song = { name: draft.name, duration: Math.max(lastEnd, declared), tempo, notes }
  if (draft.trackNames) {
    song.trackNames = draft.trackNames
    // Always recomputed, whatever the source (file, library, JSON), never trusted from storage.
    const hands = detectHandsFromNotes(notes, draft.trackNames)
    if (hands) song.hands = hands
  } else if (draft.hands) song.hands = draft.hands
  return song
}
