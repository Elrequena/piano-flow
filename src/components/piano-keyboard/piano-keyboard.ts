import type { AppSettings } from '../../models/app-settings.ts'
import type { NoteIndex } from '../../services/note-index.ts'
import { getOctaveColor, getReadableTextColor } from '../../utils/color-utils.ts'
import { getContext2d, observeCanvasSize, type CanvasSize } from '../../utils/dom-utils.ts'
import {
  createKeyboardLayout,
  getPitchRange,
  type KeyboardLayout,
} from '../../utils/keyboard-layout.ts'
import { createLabelTable, getOctave, getPitchClass } from '../../utils/note-utils.ts'
import './piano-keyboard.css'

const BACKGROUND = '#0b0f19'
const WHITE_KEY = '#f1f5f9'
const BLACK_KEY = '#1a2030'
const BLACK_KEY_HEIGHT_RATIO = 0.62
const WHITE_STRIP_HEIGHT = 6
const BLACK_STRIP_HEIGHT = 4
const MIN_LABEL_WIDTH = 14

/** Purely visual keyboard: it never reacts to input, it only lights up the sounding notes. */
export class PianoKeyboard {
  private readonly canvas: HTMLCanvasElement
  private readonly context: CanvasRenderingContext2D
  private readonly stopObserving: () => void
  private settings: AppSettings | null = null
  private index: NoteIndex | null = null
  private layout: KeyboardLayout | null = null
  private labels: string[] = []
  private size: CanvasSize = { width: 1, height: 1, dpr: 1 }
  private position = 0
  private readonly active = new Set<number>()

  constructor(host: HTMLElement) {
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'piano-keyboard'
    this.canvas.setAttribute('aria-label', 'Teclado de piano')
    host.append(this.canvas)
    this.context = getContext2d(this.canvas)
    this.stopObserving = observeCanvasSize(this.canvas, (size) => {
      this.size = size
      this.rebuildLayout()
      this.render()
    })
  }

  setSettings(settings: AppSettings): void {
    this.settings = settings
    this.labels = createLabelTable(settings.notation)
    this.rebuildLayout()
    this.render()
  }

  setSong(index: NoteIndex | null): void {
    this.index = index
    this.render()
  }

  destroy(): void {
    this.stopObserving()
    this.canvas.remove()
  }

  render(position: number = this.position): void {
    this.position = position
    const { width, height, dpr } = this.size
    const { context } = this
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    context.fillStyle = BACKGROUND
    context.fillRect(0, 0, width, height)
    if (!this.layout || !this.settings) return

    this.collectActivePitches()
    this.drawKeys(this.layout, this.settings, false)
    this.drawKeys(this.layout, this.settings, true)
  }

  private rebuildLayout(): void {
    if (!this.settings) return
    const { firstOctave, octaveCount } = this.settings.keyboard
    this.layout = createKeyboardLayout(getPitchRange(firstOctave, octaveCount), this.size.width)
  }

  private collectActivePitches(): void {
    this.active.clear()
    this.index?.forEachInWindow(this.position, this.position, (note) => {
      this.active.add(note.pitch)
    })
  }

  private drawKeys(layout: KeyboardLayout, settings: AppSettings, blackPass: boolean): void {
    const { context } = this
    const { height } = this.size
    const blackHeight = height * BLACK_KEY_HEIGHT_RATIO

    for (let pitch = layout.range.low; pitch <= layout.range.high; pitch++) {
      const key = layout.keys[pitch - layout.range.low]
      if (key.isBlack !== blackPass) continue

      const color = getOctaveColor(settings.octaveColors, getOctave(pitch))
      const isActive = this.active.has(pitch)
      const keyHeight = key.isBlack ? blackHeight : height
      const stripHeight = key.isBlack ? BLACK_STRIP_HEIGHT : WHITE_STRIP_HEIGHT
      const gap = key.isBlack ? 0 : 1

      context.fillStyle = isActive ? color : key.isBlack ? BLACK_KEY : WHITE_KEY
      context.fillRect(key.x, 0, key.width - gap, keyHeight)
      context.fillStyle = color
      context.fillRect(key.x, keyHeight - stripHeight, key.width - gap, stripHeight)

      if (key.width < MIN_LABEL_WIDTH) continue
      const background = isActive ? color : key.isBlack ? BLACK_KEY : WHITE_KEY
      this.drawLabel(
        pitch,
        key.x + (key.width - gap) / 2,
        keyHeight - stripHeight - 5,
        key.width,
        background,
      )
    }
  }

  private drawLabel(
    pitch: number,
    centerX: number,
    baseline: number,
    keyWidth: number,
    background: string,
  ): void {
    // Dense keyboards only have room for the C of each octave.
    const isCrowded = keyWidth < 18 && getPitchClass(pitch) !== 0
    if (isCrowded) return
    const { context } = this
    context.font = `600 ${Math.min(12, Math.floor(keyWidth * 0.55))}px system-ui, sans-serif`
    context.textAlign = 'center'
    context.textBaseline = 'alphabetic'
    context.fillStyle = getReadableTextColor(background)
    context.fillText(this.labels[pitch], centerX, baseline, keyWidth - 2)
  }
}
