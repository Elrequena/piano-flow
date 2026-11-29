import type { NotationSettings } from '../models/app-settings.ts'

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const
export const SOLFEGE_NAMES = [
  'Do',
  'Do#',
  'Re',
  'Re#',
  'Mi',
  'Fa',
  'Fa#',
  'Sol',
  'Sol#',
  'La',
  'La#',
  'Si',
]
const SCALE_DEGREES = ['1', '1#', '2', '2#', '3', '4', '4#', '5', '5#', '6', '6#', '7']
const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10])

export const MIDI_PITCH_COUNT = 128

/** Custom labels start from the solfege names, so editing is a tweak, not a rewrite. */
export const DEFAULT_CUSTOM_LABELS: Readonly<Record<number, string>> = Object.fromEntries(
  SOLFEGE_NAMES.map((name, pitchClass) => [pitchClass, name]),
)

export function getPitchClass(pitch: number): number {
  return ((pitch % 12) + 12) % 12
}

/** Scientific pitch notation: MIDI 60 is C4, so octave = floor(pitch / 12) - 1. */
export function getOctave(pitch: number): number {
  return Math.floor(pitch / 12) - 1
}

export function isBlackKey(pitch: number): boolean {
  return BLACK_PITCH_CLASSES.has(getPitchClass(pitch))
}

/** Standard name with octave, e.g. "C#4". */
export function getNoteName(pitch: number): string {
  return `${NOTE_NAMES[getPitchClass(pitch)]}${getOctave(pitch)}`
}

function getBaseLabel(pitch: number, notation: NotationSettings): string {
  const pitchClass = getPitchClass(pitch)
  switch (notation.type) {
    case 'letters':
      return NOTE_NAMES[pitchClass]
    case 'solfege':
      return SOLFEGE_NAMES[pitchClass]
    case 'scale-numbers':
      // Degree 1 is always C (Do).
      return SCALE_DEGREES[pitchClass]
    case 'custom':
      return notation.customLabels[pitchClass] ?? NOTE_NAMES[pitchClass]
  }
}

export function getNoteLabel(pitch: number, notation: NotationSettings): string {
  const base = getBaseLabel(pitch, notation)
  return notation.showOctave ? `${base}${getOctave(pitch)}` : base
}

/** Precomputed labels for every MIDI pitch, so drawing never builds strings. */
export function createLabelTable(notation: NotationSettings): string[] {
  return Array.from({ length: MIDI_PITCH_COUNT }, (_, pitch) => getNoteLabel(pitch, notation))
}
