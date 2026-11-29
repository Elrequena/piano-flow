import { isBlackKey } from './note-utils.ts'

const BLACK_KEY_WIDTH_RATIO = 0.6

export interface PitchRange {
  /** Lowest visible pitch (always a C). */
  low: number
  /** Highest visible pitch (always a B). */
  high: number
}

export interface KeyGeometry {
  x: number
  width: number
  isBlack: boolean
}

export interface KeyboardLayout {
  range: PitchRange
  whiteKeyWidth: number
  /** Geometry of each visible key, indexed by `pitch - range.low`. */
  keys: KeyGeometry[]
}

export function getPitchRange(firstOctave: number, octaveCount: number): PitchRange {
  return { low: (firstOctave + 1) * 12, high: (firstOctave + octaveCount + 1) * 12 - 1 }
}

export function isPitchVisible(range: PitchRange, pitch: number): boolean {
  return pitch >= range.low && pitch <= range.high
}

/**
 * Single source of truth for horizontal positions, shared by the keyboard and the
 * piano roll so that every falling note lines up exactly with its key.
 */
export function createKeyboardLayout(range: PitchRange, totalWidth: number): KeyboardLayout {
  let whiteCount = 0
  for (let pitch = range.low; pitch <= range.high; pitch++) {
    if (!isBlackKey(pitch)) whiteCount++
  }
  const whiteKeyWidth = totalWidth / whiteCount
  const blackKeyWidth = whiteKeyWidth * BLACK_KEY_WIDTH_RATIO

  const keys: KeyGeometry[] = []
  let whitesBefore = 0
  for (let pitch = range.low; pitch <= range.high; pitch++) {
    if (isBlackKey(pitch)) {
      const center = whitesBefore * whiteKeyWidth
      keys.push({ x: center - blackKeyWidth / 2, width: blackKeyWidth, isBlack: true })
      continue
    }
    keys.push({ x: whitesBefore * whiteKeyWidth, width: whiteKeyWidth, isBlack: false })
    whitesBefore++
  }
  return { range, whiteKeyWidth, keys }
}

export function getKeyGeometry(layout: KeyboardLayout, pitch: number): KeyGeometry | null {
  if (!isPitchVisible(layout.range, pitch)) return null
  return layout.keys[pitch - layout.range.low]
}
