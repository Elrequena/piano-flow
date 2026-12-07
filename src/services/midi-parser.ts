import type { Midi } from '@tonejs/midi'
import type { MidiNote } from '../models/midi-note.ts'
import { createSong, SongImportError, type Song } from '../models/song.ts'
import { loadMidiClass } from './midi-library.ts'

/**
 * Converts a MIDI file into the internal Song model.
 * Percussion tracks are skipped: their "pitches" are drum sounds, not piano notes.
 */
export async function parseMidi(
  data: ArrayBuffer | Uint8Array,
  fallbackName: string,
): Promise<Song> {
  const midi = await readMidi(data)
  const notes: MidiNote[] = []
  const trackNames: Record<number, string> = {}

  midi.tracks.forEach((track, trackIndex) => {
    if (track.instrument.percussion) return
    const trackNotes = track.notes.map((note) => ({
      pitch: note.midi,
      start: note.time,
      duration: note.duration,
      velocity: note.velocity,
      channel: track.channel,
      track: trackIndex,
    }))
    notes.push(...trackNotes)
    if (trackNotes.length > 0 && track.name.trim()) trackNames[trackIndex] = track.name.trim()
  })

  return createSong({
    name: midi.name.trim() || fallbackName,
    tempo: midi.header.tempos[0]?.bpm,
    notes,
    trackNames,
  })
}

async function readMidi(data: ArrayBuffer | Uint8Array): Promise<Midi> {
  const MidiClass = await loadMidiClass()
  try {
    return new MidiClass(data)
  } catch (cause) {
    throw new SongImportError('El archivo no es un MIDI válido o está dañado.', { cause })
  }
}
