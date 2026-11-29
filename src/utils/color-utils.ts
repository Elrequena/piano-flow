/** Distinguishable on a dark background. Index = octave number. */
export const DEFAULT_OCTAVE_COLORS: Readonly<Record<number, string>> = {
  [-1]: '#94a3b8',
  0: '#f87171',
  1: '#fb923c',
  2: '#facc15',
  3: '#4ade80',
  4: '#22d3ee',
  5: '#60a5fa',
  6: '#a78bfa',
  7: '#f472b6',
  8: '#e879f9',
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value)
}

/** Color of an octave. Depends only on the octave number, never on the visible range. */
export function getOctaveColor(colors: Readonly<Record<number, string>>, octave: number): string {
  return colors[octave] ?? DEFAULT_OCTAVE_COLORS[octave] ?? generateOctaveColor(octave)
}

function generateOctaveColor(octave: number): string {
  const hue = (((octave * 47) % 360) + 360) % 360
  return hslToHex(hue, 70, 65)
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const s = saturation / 100
  const l = lightness / 100
  const channel = (n: number): string => {
    const k = (n + hue / 30) % 12
    const a = s * Math.min(l, 1 - l)
    const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}

const DARK_TEXT = '#0b0f19'
const LIGHT_TEXT = '#ffffff'

/** Picks black or white text depending on the background luminance. */
export function getReadableTextColor(background: string): string {
  if (!isHexColor(background)) return LIGHT_TEXT
  const [r, g, b] = [1, 3, 5].map((i) => {
    const value = parseInt(background.slice(i, i + 2), 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.35 ? DARK_TEXT : LIGHT_TEXT
}
