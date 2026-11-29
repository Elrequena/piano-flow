import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { SongImportError } from '../src/models/song.ts'
import { parseSongJson } from '../src/services/json-parser.ts'
import { loadMidiClass } from '../src/services/midi-library.ts'
import { parseMidi } from '../src/services/midi-parser.ts'
import { createNoteIndex } from '../src/services/note-index.ts'

async function buildMidi(): Promise<Uint8Array> {
  const Midi = await loadMidiClass()
  const midi = new Midi()
  midi.header.setTempo(90)
  midi.name = 'Test song'
  const melody = midi.addTrack()
  melody.addNote({ midi: 64, time: 1, duration: 0.5, velocity: 0.7 })
  melody.addNote({ midi: 60, time: 0, duration: 2 })
  const bass = midi.addTrack()
  bass.addNote({ midi: 48, time: 0, duration: 4 })
  return midi.toArray()
}

describe('midi parser', () => {
  it('converts MIDI to the internal model', async () => {
    const song = await parseMidi(await buildMidi(), 'fallback')
    assert.equal(song.name, 'Test song')
    assert.equal(Math.round(song.tempo), 90)
    assert.equal(song.notes.length, 3)
    assert.ok(Math.abs(song.duration - 4) < 0.01)
    const melody = song.notes.find((note) => note.pitch === 64)
    assert.ok(Math.abs((melody?.start ?? 0) - 1) < 0.01)
    assert.equal(melody?.track, 0)
    assert.equal(song.notes.find((note) => note.pitch === 48)?.track, 1)
  })

  it('sorts notes by start time and keeps simultaneous notes', async () => {
    const song = await parseMidi(await buildMidi(), 'fallback')
    const starts = song.notes.map((note) => note.start)
    assert.deepEqual(
      starts,
      [...starts].sort((a, b) => a - b),
    )
    assert.equal(starts.filter((start) => start === 0).length, 2)
  })

  it('rejects invalid data', async () => {
    await assert.rejects(parseMidi(new Uint8Array([1, 2, 3]), 'x'), SongImportError)
  })

  it('rejects a MIDI without notes', async () => {
    const Midi = await loadMidiClass()
    await assert.rejects(parseMidi(new Midi().toArray(), 'x'), /no contiene notas/)
  })
})

const validJson = {
  version: 1,
  name: 'Für Elise',
  duration: 10,
  tempo: 120,
  notes: [
    { pitch: 76, start: 0.5, duration: 0.5, velocity: 0.8, channel: 0, track: 0 },
    { pitch: 75, start: 0, duration: 0.5, velocity: 0.8, channel: 0, track: 0 },
  ],
}

describe('json parser', () => {
  it('produces the same model as the MIDI parser', () => {
    const song = parseSongJson(JSON.stringify(validJson), 'fallback')
    assert.equal(song.name, 'Für Elise')
    assert.equal(song.duration, 10)
    assert.deepEqual(
      song.notes.map((note) => note.pitch),
      [75, 76],
    )
  })

  it('extends the duration to cover the last note', () => {
    const song = parseSongJson(JSON.stringify({ ...validJson, duration: 0.1 }), 'x')
    assert.equal(song.duration, 1)
  })

  it('applies defaults for optional fields and the fallback name', () => {
    const song = parseSongJson(
      JSON.stringify({ version: 1, notes: [{ pitch: 60, start: 0, duration: 1 }] }),
      'file',
    )
    assert.equal(song.name, 'file')
    assert.equal(song.notes[0].velocity, 0.8)
  })

  const invalid: Array<[string, string, RegExp]> = [
    ['malformed json', '{nope', /JSON válido/],
    ['non-object', '[]', /objeto/],
    ['missing version', JSON.stringify({ notes: [] }), /Versión/],
    ['future version', JSON.stringify({ ...validJson, version: 2 }), /Versión/],
    ['missing notes', JSON.stringify({ version: 1 }), /notes/],
    ['empty notes', JSON.stringify({ version: 1, notes: [] }), /no contiene notas/],
    [
      'pitch out of range',
      JSON.stringify({ version: 1, notes: [{ pitch: 200, start: 0, duration: 1 }] }),
      /Nota 1.*pitch/,
    ],
    [
      'negative start',
      JSON.stringify({ version: 1, notes: [{ pitch: 60, start: -1, duration: 1 }] }),
      /start/,
    ],
    [
      'zero duration',
      JSON.stringify({ version: 1, notes: [{ pitch: 60, start: 0, duration: 0 }] }),
      /duration/,
    ],
    [
      'bad velocity',
      JSON.stringify({ version: 1, notes: [{ pitch: 60, start: 0, duration: 1, velocity: 5 }] }),
      /velocity/,
    ],
  ]
  for (const [name, text, message] of invalid) {
    it(`rejects ${name}`, () => {
      assert.throws(
        () => parseSongJson(text, 'x'),
        (error: unknown) => {
          assert.ok(error instanceof SongImportError)
          assert.match(error.message, message)
          return true
        },
      )
    })
  }
})

describe('note index', () => {
  const song = parseSongJson(
    JSON.stringify({
      version: 1,
      notes: [
        { pitch: 60, start: 0, duration: 10 },
        { pitch: 62, start: 2, duration: 1 },
        { pitch: 64, start: 20, duration: 1 },
      ],
    }),
    'x',
  )
  const visible = (from: number, to: number): number[] => {
    const pitches: number[] = []
    createNoteIndex(song).forEachInWindow(from, to, (note) => pitches.push(note.pitch))
    return pitches
  }

  it('returns notes overlapping the window, including long ones that started earlier', () => {
    assert.deepEqual(visible(5, 8), [60])
    assert.deepEqual(visible(0, 4), [60, 62])
  })

  it('includes notes starting exactly at the window end and excludes notes already finished', () => {
    assert.deepEqual(visible(12, 20), [64])
    assert.deepEqual(visible(3, 3), [60])
  })
})
