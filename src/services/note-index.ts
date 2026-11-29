import type { MidiNote } from '../models/midi-note.ts'
import type { Song } from '../models/song.ts'

export interface NoteIndex {
  /**
   * Calls `visit` for every note sounding at some point in [from, to]
   * (start <= to and end > from), without scanning the whole song.
   */
  forEachInWindow(from: number, to: number, visit: (note: MidiNote) => void): void
}

/** Notes in `song` are sorted by start, so a binary search bounds the scan. */
export function createNoteIndex(song: Song): NoteIndex {
  const { notes } = song
  const maxDuration = notes.reduce((max, note) => Math.max(max, note.duration), 0)

  function firstIndexStartingAtOrAfter(time: number): number {
    let low = 0
    let high = notes.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (notes[mid].start < time) low = mid + 1
      else high = mid
    }
    return low
  }

  return {
    forEachInWindow(from, to, visit) {
      for (let i = firstIndexStartingAtOrAfter(from - maxDuration); i < notes.length; i++) {
        const note = notes[i]
        if (note.start > to) return
        if (note.start + note.duration > from) visit(note)
      }
    },
  }
}
