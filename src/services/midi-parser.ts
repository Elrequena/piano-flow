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

  midi.tracks.forEach((track, trackIndex) => {
    if (track.instrument.percussion) return
    for (const note of track.notes) {
      notes.push({
        pitch: note.midi,
        start: note.time,
        duration: note.duration,
        velocity: note.velocity,
        channel: track.channel,
        track: trackIndex,
      })
    }
  })

  return createSong({
    name: midi.name.trim() || fallbackName,
    tempo: midi.header.tempos[0]?.bpm,
    notes,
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
