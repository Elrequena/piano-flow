import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { NotationSettings } from '../src/models/app-settings.ts'
import { getOctaveColor, DEFAULT_OCTAVE_COLORS } from '../src/utils/color-utils.ts'
import {
  createKeyboardLayout,
  getKeyGeometry,
  getPitchRange,
} from '../src/utils/keyboard-layout.ts'
import {
  DEFAULT_CUSTOM_LABELS,
  getNoteLabel,
  getNoteName,
  getOctave,
  isBlackKey,
} from '../src/utils/note-utils.ts'
import { formatTime } from '../src/utils/time-utils.ts'

const letters: NotationSettings = {
  type: 'letters',
  showOctave: false,
  customLabels: { ...DEFAULT_CUSTOM_LABELS },
}

describe('note utils', () => {
  it('maps MIDI pitch to scientific names', () => {
    assert.equal(getNoteName(60), 'C4')
    assert.equal(getNoteName(21), 'A0')
    assert.equal(getNoteName(108), 'C8')
    assert.equal(getNoteName(61), 'C#4')
  })

  it('computes octaves, including negative ones', () => {
    assert.equal(getOctave(0), -1)
    assert.equal(getOctave(11), -1)
    assert.equal(getOctave(12), 0)
    assert.equal(getOctave(59), 3)
    assert.equal(getOctave(60), 4)
  })

  it('detects black keys', () => {
    assert.deepEqual([60, 61, 62, 63, 64, 65, 66].map(isBlackKey), [
      false,
      true,
      false,
      true,
      false,
      false,
      true,
    ])
  })

  it('labels notes in every notation', () => {
    assert.equal(getNoteLabel(62, letters), 'D')
    assert.equal(getNoteLabel(62, { ...letters, showOctave: true }), 'D4')
    assert.equal(getNoteLabel(62, { ...letters, type: 'solfege' }), 'Re')
    assert.equal(getNoteLabel(68, { ...letters, type: 'solfege' }), 'Sol#')
    assert.equal(getNoteLabel(67, { ...letters, type: 'scale-numbers' }), '5')
  })

  it('uses C as degree 1', () => {
    const degrees = { ...letters, type: 'scale-numbers' as const }
    assert.equal(getNoteLabel(60, degrees), '1')
    assert.equal(getNoteLabel(71, degrees), '7')
  })

  it('uses custom labels for all twelve notes', () => {
    const custom = {
      ...letters,
      type: 'custom' as const,
      customLabels: { ...DEFAULT_CUSTOM_LABELS, 1: 'X' },
    }
    assert.equal(getNoteLabel(61, custom), 'X')
    assert.equal(getNoteLabel(73, custom), 'X')
    assert.equal(getNoteLabel(64, custom), 'Mi')
  })
})

describe('octave colors', () => {
  it('depends on the octave, not on the visible range', () => {
    const colors = { ...DEFAULT_OCTAVE_COLORS, 4: '#123456' }
    assert.equal(getOctaveColor(colors, 4), '#123456')
    assert.equal(getOctaveColor(colors, 3), DEFAULT_OCTAVE_COLORS[3])
  })

  it('generates a valid color for octaves outside the palette', () => {
    assert.match(getOctaveColor({}, 12), /^#[0-9a-f]{6}$/)
    assert.notEqual(getOctaveColor({}, 12), getOctaveColor({}, 13))
  })

  it('gives each default octave a different color', () => {
    const values = Object.values(DEFAULT_OCTAVE_COLORS)
    assert.equal(new Set(values).size, values.length)
  })
})

describe('keyboard layout', () => {
  it('spans five octaves by default with 35 white keys', () => {
    const range = getPitchRange(2, 5)
    assert.equal(range.low, 36)
    assert.equal(range.high, 95)
    const layout = createKeyboardLayout(range, 700)
    assert.equal(layout.whiteKeyWidth, 20)
  })

  it('places notes exactly over their keys', () => {
    const layout = createKeyboardLayout(getPitchRange(4, 1), 140)
    const c4 = getKeyGeometry(layout, 60)
    const d4 = getKeyGeometry(layout, 62)
    const cSharp = getKeyGeometry(layout, 61)
    assert.deepEqual([c4?.x, c4?.width], [0, 20])
    assert.deepEqual([d4?.x, d4?.width], [20, 20])
    // Black key is centered on the boundary between C and D.
    assert.equal((cSharp?.x ?? 0) + (cSharp?.width ?? 0) / 2, 20)
  })

  it('returns null for pitches outside the visible range', () => {
    const layout = createKeyboardLayout(getPitchRange(4, 1), 140)
    assert.equal(getKeyGeometry(layout, 59), null)
    assert.equal(getKeyGeometry(layout, 72), null)
  })
})

describe('time utils', () => {
  it('formats seconds as m:ss', () => {
    assert.equal(formatTime(0), '0:00')
    assert.equal(formatTime(65.9), '1:05')
    assert.equal(formatTime(-3), '0:00')
  })
})
