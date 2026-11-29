import { clamp } from '../utils/math-utils.ts'

export const SETTINGS_VERSION = 1

export const MIN_OCTAVE = -1
export const MAX_OCTAVE = 8
export const MIN_OCTAVE_COUNT = 1
export const MAX_OCTAVE_COUNT = 8

export const MIN_FALL_SPEED = 0.2
export const MAX_FALL_SPEED = 3
export const FALL_SPEED_STEP = 0.1

export const MIN_REWIND_INTERVAL = 1
export const MAX_REWIND_INTERVAL = 60

export const MAX_CUSTOM_LABEL_LENGTH = 6

export const NOTATION_TYPES = ['letters', 'solfege', 'scale-numbers', 'custom'] as const
export type NotationType = (typeof NOTATION_TYPES)[number]

export interface NotationSettings {
  type: NotationType
  showOctave: boolean
  /** Tonic used by the scale-degree notation (a letter name such as "C" or "F#"). */
  /** Label for each pitch class (0 = C ... 11 = B). */
  customLabels: Record<number, string>
}

export interface AppSettings {
  version: number
  playback: {
    /** Playback rate multiplier; 1 = real time. */
    fallSpeed: number
    /** Seconds skipped by the rewind / forward buttons. */
    rewindInterval: number
    /** Restart automatically when the song ends. */
    loop: boolean
  }
  keyboard: {
    firstOctave: number
    octaveCount: number
  }
  /** Color per octave number. Octaves without an entry use the default palette. */
  octaveColors: Record<number, string>
  notation: NotationSettings
}

export interface KeyboardRangeSettings {
  firstOctave: number
  octaveCount: number
}

/** Keeps the visible range inside the octaves the app can display. */
export function clampKeyboardRange(
  firstOctave: number,
  octaveCount: number,
): KeyboardRangeSettings {
  const count = clamp(Math.round(octaveCount), MIN_OCTAVE_COUNT, MAX_OCTAVE_COUNT)
  const first = clamp(Math.round(firstOctave), MIN_OCTAVE, MAX_OCTAVE - count + 1)
  return { firstOctave: first, octaveCount: count }
}
