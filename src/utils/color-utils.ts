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

export const CONTRAST_LIGHT = '#FFFFFF'
export const CONTRAST_DARK = '#111827'
/** Tile area behind translucent colors. */
const TILE_BACKDROP = '#0b0f19'

type Rgb = readonly [number, number, number]

/** Parses #rgb, #rgba, #rrggbb and #rrggbbaa; alpha is composited over `backdrop`. */
function parseHexColor(value: string, backdrop: Rgb): Rgb | null {
  const match = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim())
  if (!match) return null
  let hex = match[1]
  if (hex.length <= 4) hex = [...hex].map((c) => c + c).join('')
  const channels = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const alpha = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
  return channels.map((c, i) => c * alpha + backdrop[i] * (1 - alpha)) as unknown as Rgb
}

function relativeLuminance([r, g, b]: Rgb): number {
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const value = channel / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
}

/** WCAG contrast ratio between two luminances (1 to 21). */
function contrastRatio(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

const LIGHT_LUMINANCE = 1
const DARK_LUMINANCE = relativeLuminance([0x11, 0x18, 0x27])
const contrastCache = new Map<string, string>()

/**
 * White or dark (#111827), whichever has the higher WCAG contrast against `fill`.
 * Results are cached per color string, so a changed octave color is picked up
 * automatically and the render loop never recomputes it.
 */
export function getContrastColor(fill: string): string {
  const cached = contrastCache.get(fill)
  if (cached) return cached
  const backdrop = parseHexColor(TILE_BACKDROP, [0, 0, 0]) as Rgb
  const rgb = parseHexColor(fill, backdrop)
  const result =
    !rgb ||
    contrastRatio(relativeLuminance(rgb), LIGHT_LUMINANCE) >=
      contrastRatio(relativeLuminance(rgb), DARK_LUMINANCE)
      ? CONTRAST_LIGHT
      : CONTRAST_DARK
  contrastCache.set(fill, result)
  return result
}
