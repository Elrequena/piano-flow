import {
  clampKeyboardRange,
  MAX_CUSTOM_LABEL_LENGTH,
  MAX_FALL_SPEED,
  MAX_REWIND_INTERVAL,
  MIN_FALL_SPEED,
  MIN_REWIND_INTERVAL,
  NOTATION_TYPES,
  SETTINGS_VERSION,
  type AppSettings,
  type NotationType,
} from '../models/app-settings.ts'
import { DEFAULT_OCTAVE_COLORS, isHexColor } from '../utils/color-utils.ts'
import { clamp } from '../utils/math-utils.ts'
import { DEFAULT_CUSTOM_LABELS } from '../utils/note-utils.ts'

/** Persistence contract. A remote (e.g. Firestore) implementation can replace the local one. */
export interface SettingsRepository {
  /** Never rejects for missing data (returns defaults); rejects with SettingsLoadError if stored data is unreadable. */
  load(): Promise<AppSettings>
  save(settings: AppSettings): Promise<void>
}

export class SettingsLoadError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'SettingsLoadError'
  }
}

export function createDefaultSettings(): AppSettings {
  return {
    version: SETTINGS_VERSION,
    playback: { fallSpeed: 1, rewindInterval: 5, loop: false },
    keyboard: { firstOctave: 2, octaveCount: 5 },
    octaveColors: { ...DEFAULT_OCTAVE_COLORS },
    notation: {
      type: 'solfege',
      showOctave: false,
      customLabels: { ...DEFAULT_CUSTOM_LABELS },
    },
  }
}

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown): JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : {}
}

function readNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return clamp(value, min, max)
}

function readOctaveColors(value: unknown): Record<number, string> {
  const colors = { ...DEFAULT_OCTAVE_COLORS }
  for (const [key, color] of Object.entries(asRecord(value))) {
    const octave = Number(key)
    if (Number.isInteger(octave) && isHexColor(color)) colors[octave] = color.toLowerCase()
  }
  return colors
}

function readCustomLabels(value: unknown): Record<number, string> {
  const stored = asRecord(value)
  const labels = { ...DEFAULT_CUSTOM_LABELS }
  for (let pitchClass = 0; pitchClass < 12; pitchClass++) {
    const label = stored[pitchClass]
    if (typeof label !== 'string') continue
    const trimmed = label.trim()
    if (trimmed && trimmed.length <= MAX_CUSTOM_LABEL_LENGTH) labels[pitchClass] = trimmed
  }
  return labels
}

/**
 * Builds a valid AppSettings from untrusted data. Every invalid field falls back to
 * its default independently, so partial or corrupt data never breaks the app.
 */
export function normalizeSettings(raw: unknown): AppSettings {
  const defaults = createDefaultSettings()
  const data = asRecord(raw)
  const playback = asRecord(data.playback)
  const keyboard = asRecord(data.keyboard)
  const notation = asRecord(data.notation)

  const range = clampKeyboardRange(
    readNumber(keyboard.firstOctave, -100, 100, defaults.keyboard.firstOctave),
    readNumber(keyboard.octaveCount, -100, 100, defaults.keyboard.octaveCount),
  )
  const type = NOTATION_TYPES.includes(notation.type as NotationType)
    ? (notation.type as NotationType)
    : defaults.notation.type

  return {
    version: SETTINGS_VERSION,
    playback: {
      fallSpeed:
        Math.round(
          readNumber(
            playback.fallSpeed,
            MIN_FALL_SPEED,
            MAX_FALL_SPEED,
            defaults.playback.fallSpeed,
          ) * 100,
        ) / 100,
      rewindInterval: Math.round(
        readNumber(
          playback.rewindInterval,
          MIN_REWIND_INTERVAL,
          MAX_REWIND_INTERVAL,
          defaults.playback.rewindInterval,
        ),
      ),
      loop: typeof playback.loop === 'boolean' ? playback.loop : defaults.playback.loop,
    },
    keyboard: range,
    octaveColors: readOctaveColors(data.octaveColors),
    notation: {
      type,
      showOctave:
        typeof notation.showOctave === 'boolean'
          ? notation.showOctave
          : defaults.notation.showOctave,
      customLabels: readCustomLabels(notation.customLabels),
    },
  }
}
