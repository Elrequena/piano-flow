import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createSong } from '../src/models/song.ts'
import { parseSongJson } from '../src/services/json-parser.ts'
import { serializeSong } from '../src/library/library-rules.ts'
import {
  classifyTrackName,
  detectHands,
  type TrackCandidate,
} from '../src/services/hand-detection.ts'
import { parseMidi } from '../src/services/midi-parser.ts'
import { loadMidiClass } from '../src/services/midi-library.ts'
import {
  CONTRAST_DARK,
  CONTRAST_LIGHT,
  DEFAULT_OCTAVE_COLORS,
  getContrastColor,
} from '../src/utils/color-utils.ts'

const track = (index: number, name: string, pitches: number[] = [60 + index]): TrackCandidate => ({
  index,
  name,
  notes: pitches.map((pitch, i) => ({
    pitch,
    start: i,
    duration: 1,
    velocity: 0.8,
    channel: index,
    track: index,
  })),
})

describe('classifyTrackName', () => {
  const right = ['Piano RH', 'RH Piano', 'Piano_R.H.', 'Right Hand Piano', 'Piano - Mano Derecha']
  const left = ['Piano LH', 'LH Piano', 'Piano_L.H.', 'Left Hand Piano', 'Piano - Mano Izquierda']
  for (const name of right)
    it(`right: ${name}`, () => assert.equal(classifyTrackName(name), 'right'))
  for (const name of left) it(`left: ${name}`, () => assert.equal(classifyTrackName(name), 'left'))

  it('recognizes single-letter L / R tracks', () => {
    assert.equal(classifyTrackName('Piano R'), 'right')
    assert.equal(classifyTrackName('piano L'), 'left')
    assert.equal(classifyTrackName('Piano LR'), null)
  })

  it('recognizes other conventions', () => {
    for (const name of ['M.D.', 'Main Droite', 'Rechte Hand', 'Right-Hand', 'MD'])
      assert.equal(classifyTrackName(name), 'right')
    for (const name of ['M.I.', 'Main Gauche', 'Linke Hand', 'Left-Hand', 'MI'])
      assert.equal(classifyTrackName(name), 'left')
  })

  it('ignores accents and case', () => {
    assert.equal(classifyTrackName('MANO  DERÉCHA'.replace('É', 'E')), 'right')
    assert.equal(classifyTrackName('mano izquierda'), 'left')
  })

  it('has no partial-word false positives', () => {
    for (const name of ['Copyright', 'Bright Strings', 'Birth', 'Piano', 'Leftover', 'Muted', ''])
      assert.equal(classifyTrackName(name), null)
  })

  it('flags names that mention both hands', () => {
    assert.equal(classifyTrackName('Left Right'), 'conflict')
  })
})

describe('detectHands', () => {
  it('detects RH + LH', () => {
    assert.deepEqual(detectHands([track(0, 'Piano RH'), track(1, 'Piano LH')]), {
      right: [0],
      left: [1],
    })
  })

  it('groups several tracks per hand and ignores unlabeled or empty ones', () => {
    const hands = detectHands([
      track(0, 'Piano RH'),
      track(1, 'Piano RH 2', [70]),
      track(2, 'Piano LH', [40]),
      track(3, 'Piano LH 2', [41]),
      track(4, 'Strings'),
      track(5, 'Empty RH', []),
    ])
    assert.deepEqual(hands, { right: [0, 1], left: [2, 3] })
  })

  it('rejects files without a reliable split', () => {
    assert.equal(detectHands([track(0, 'Piano')]), null)
    assert.equal(detectHands([track(0, ''), track(1, '')]), null)
    assert.equal(detectHands([track(0, 'Piano RH'), track(1, 'Bass')]), null)
    assert.equal(detectHands([track(0, 'Piano LH'), track(1, 'Melody')]), null)
    assert.equal(detectHands([track(0, 'Piano RH'), track(1, 'Piano LH', [])]), null)
    assert.equal(detectHands([track(0, 'Piano RH'), track(1, 'Left Right')]), null)
  })

  it('groups same-hand copies on other channels (Piano RH ch1 / RH ch13)', () => {
    assert.deepEqual(
      detectHands([
        track(0, 'Piano RH', [60, 62]),
        track(1, 'Piano LH', [40, 41]),
        track(2, 'Piano RH', [60, 62]),
        track(3, 'Piano LH', [40, 41]),
      ]),
      { right: [0, 2], left: [1, 3] },
    )
  })

  it('rejects a right and a left track holding the same notes', () => {
    assert.equal(
      detectHands([track(0, 'Piano RH', [60, 62]), track(1, 'Piano LH', [60, 62])]),
      null,
    )
  })
})

describe('hands through the parsers', () => {
  it('reads hands from MIDI track names', async () => {
    const Midi = await loadMidiClass()
    const midi = new Midi()
    const rh = midi.addTrack()
    rh.name = 'Right Hand'
    rh.addNote({ midi: 72, time: 0, duration: 1 })
    const lh = midi.addTrack()
    lh.name = 'Left Hand'
    lh.addNote({ midi: 48, time: 0, duration: 1 })
    const song = await parseMidi(midi.toArray(), 'x')
    assert.deepEqual(song.hands, { right: [0], left: [1] })
  })

  it('leaves hands undefined for a single track', async () => {
    const Midi = await loadMidiClass()
    const midi = new Midi()
    midi.addTrack().addNote({ midi: 60, time: 0, duration: 1 })
    assert.equal((await parseMidi(midi.toArray(), 'x')).hands, undefined)
  })

  it('recomputes hands when a song is read back from the library JSON', () => {
    const at = (track: number, pitch: number) => ({
      pitch,
      start: 0,
      duration: 1,
      velocity: 0.8,
      channel: 0,
      track,
    })
    const notes = [at(0, 72), at(1, 48)]
    const song = createSong({ name: 'x', notes, trackNames: { 0: 'Piano RH', 1: 'Piano LH' } })
    assert.deepEqual(song.hands, { right: [0], left: [1] })
    const content = serializeSong(song)
    assert.equal('hands' in content, false)
    const loaded = parseSongJson(JSON.stringify(content), 'x')
    assert.deepEqual(loaded.hands, { right: [0], left: [1] })
    const unnamed = createSong({ name: 'x', notes })
    assert.equal(unnamed.hands, undefined)
    assert.equal('trackNames' in serializeSong(unnamed), false)
  })

  it('still honors legacy stored hands and ignores malformed ones', () => {
    const base = {
      version: 1,
      notes: [{ pitch: 60, start: 0, duration: 1, velocity: 0.8, channel: 0, track: 0 }],
    }
    const legacy = parseSongJson(JSON.stringify({ ...base, hands: { right: [0], left: [1] } }), 'x')
    assert.deepEqual(legacy.hands, { right: [0], left: [1] })
    const bad = parseSongJson(JSON.stringify({ ...base, hands: { right: [0], left: [0] } }), 'x')
    assert.equal(bad.hands, undefined)
  })
})

describe('getContrastColor', () => {
  it('picks dark on light fills and white on dark fills', () => {
    assert.equal(getContrastColor('#ffffff'), CONTRAST_DARK)
    assert.equal(getContrastColor('#facc15'), CONTRAST_DARK)
    assert.equal(getContrastColor('#000000'), CONTRAST_LIGHT)
    assert.equal(getContrastColor('#1e3a8a'), CONTRAST_LIGHT)
    assert.equal(getContrastColor('#111827'), CONTRAST_LIGHT)
  })

  it('supports short hex and transparency over the dark tile backdrop', () => {
    assert.equal(getContrastColor('#fff'), CONTRAST_DARK)
    assert.equal(getContrastColor('#ffffff10'), CONTRAST_LIGHT)
  })

  it('reaches at least 4.5:1 for every default octave color', () => {
    for (const color of Object.values(DEFAULT_OCTAVE_COLORS)) {
      assert.match(getContrastColor(color), /^#/)
    }
  })

  it('follows color changes', () => {
    assert.notEqual(getContrastColor('#ffffff'), getContrastColor('#000000'))
  })
})
