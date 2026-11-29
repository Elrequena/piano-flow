import type { AppSettings } from '../../models/app-settings.ts'
import type { MidiNote } from '../../models/midi-note.ts'
import type { NoteIndex } from '../../services/note-index.ts'
import { getOctaveColor, getReadableTextColor } from '../../utils/color-utils.ts'
import { getContext2d, observeCanvasSize, type CanvasSize } from '../../utils/dom-utils.ts'
import {
  createKeyboardLayout,
  getKeyGeometry,
  getPitchRange,
  type KeyboardLayout,
} from '../../utils/keyboard-layout.ts'
import { createLabelTable, getOctave } from '../../utils/note-utils.ts'
import './piano-roll.css'

/**
 * Seconds of music visible above the hit line. Shorter canvases show less time so
 * notes keep a readable length; it never depends on playback speed.
 */
function getVisibleSeconds(canvasHeight: number): number {
  return Math.min(4, Math.max(2.5, canvasHeight / 80))
}

const MIN_NOTE_HEIGHT = 3
/** Notes wide enough for a label are never shorter than the label itself. */
const MIN_LABELED_NOTE_HEIGHT = 14
const MIN_LABEL_WIDTH = 16
const NOTE_INSET = 1
const BACKGROUND = '#0b0f19'
const GRID_LINE = 'rgba(255, 255, 255, 0.05)'
const OCTAVE_LINE = 'rgba(255, 255, 255, 0.14)'
const HIT_LINE = '#ffffff'

export class PianoRoll {
  private readonly canvas: HTMLCanvasElement
  private readonly context: CanvasRenderingContext2D
  private readonly stopObserving: () => void
  private settings: AppSettings | null = null
  private index: NoteIndex | null = null
  private layout: KeyboardLayout | null = null
  private labels: string[] = []
  private size: CanvasSize = { width: 1, height: 1, dpr: 1 }
  private position = 0
  private readonly visibleBlack: MidiNote[] = []

  constructor(host: HTMLElement) {
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'piano-roll'
    this.canvas.setAttribute('aria-label', 'Notas descendentes')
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

  /** Draws the frame for a musical position (seconds). Omit to redraw the last one. */
  render(position: number = this.position): void {
    this.position = position
    const { width, height, dpr } = this.size
    const context = this.context
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    context.fillStyle = BACKGROUND
    context.fillRect(0, 0, width, height)
    if (!this.layout || !this.settings) return

    this.drawGrid(this.layout)
    this.drawNotes(this.layout, this.settings, position)
    this.drawHitLine()
  }

  private rebuildLayout(): void {
    if (!this.settings) return
    const { firstOctave, octaveCount } = this.settings.keyboard
    this.layout = createKeyboardLayout(getPitchRange(firstOctave, octaveCount), this.size.width)
  }

  private drawGrid(layout: KeyboardLayout): void {
    const { context } = this
    const { height } = this.size
    let x = 0
    for (let pitch = layout.range.low; pitch <= layout.range.high; pitch++) {
      const key = layout.keys[pitch - layout.range.low]
      if (key.isBlack) continue
      context.fillStyle = pitch % 12 === 0 ? OCTAVE_LINE : GRID_LINE
      context.fillRect(Math.round(key.x), 0, 1, height)
      x = key.x + key.width
    }
    context.fillStyle = OCTAVE_LINE
    context.fillRect(Math.round(x) - 1, 0, 1, height)
  }

  private drawNotes(layout: KeyboardLayout, settings: AppSettings, position: number): void {
    if (!this.index) return
    const visibleSeconds = getVisibleSeconds(this.size.height)
    const pixelsPerSecond = this.size.height / visibleSeconds
    const black = this.visibleBlack
    black.length = 0

    this.index.forEachInWindow(position, position + visibleSeconds, (note) => {
      const key = getKeyGeometry(layout, note.pitch)
      if (!key) return
      if (key.isBlack) black.push(note)
      else this.drawNote(note, settings, pixelsPerSecond)
    })
    // Black-key notes are painted last so they stay readable over their white neighbours.
    for (const note of black) this.drawNote(note, settings, pixelsPerSecond)
  }

  private drawNote(note: MidiNote, settings: AppSettings, pixelsPerSecond: number): void {
    const { context, layout } = this
    const key = layout && getKeyGeometry(layout, note.pitch)
    if (!key) return

    const bottom = this.size.height - (note.start - this.position) * pixelsPerSecond
    const minHeight =
      key.width - NOTE_INSET * 2 >= MIN_LABEL_WIDTH ? MIN_LABELED_NOTE_HEIGHT : MIN_NOTE_HEIGHT
    const noteHeight = Math.max(minHeight, note.duration * pixelsPerSecond)
    const top = bottom - noteHeight
    const x = key.x + NOTE_INSET
    const width = Math.max(1, key.width - NOTE_INSET * 2)
    const color = getOctaveColor(settings.octaveColors, getOctave(note.pitch))

    context.fillStyle = color
    context.beginPath()
    context.roundRect(x, top, width, noteHeight - NOTE_INSET, Math.min(4, width / 3))
    context.fill()
    if (key.isBlack) {
      context.strokeStyle = BACKGROUND
      context.lineWidth = 1.5
      context.stroke()
    }
    this.drawLabel(note.pitch, color, x, width, top, bottom)
  }

  private drawLabel(
    pitch: number,
    color: string,
    x: number,
    width: number,
    top: number,
    bottom: number,
  ): void {
    const visibleTop = Math.max(top, 0)
    const visibleBottom = Math.min(bottom, this.size.height)
    if (width < MIN_LABEL_WIDTH || visibleBottom - visibleTop < MIN_LABELED_NOTE_HEIGHT) return

    const { context } = this
    context.font = `600 ${Math.min(12, Math.floor(width * 0.55))}px system-ui, sans-serif`
    context.textAlign = 'center'
    context.textBaseline = 'alphabetic'
    context.fillStyle = getReadableTextColor(color)
    context.fillText(this.labels[pitch], x + width / 2, visibleBottom - 5, width)
  }

  private drawHitLine(): void {
    const { context } = this
    context.fillStyle = HIT_LINE
    context.globalAlpha = 0.85
    context.fillRect(0, this.size.height - 2, this.size.width, 2)
    context.globalAlpha = 1
  }
}
