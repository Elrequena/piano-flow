import { clampKeyboardRange, type AppSettings } from '../../models/app-settings.ts'
import { h } from '../../utils/dom-utils.ts'
import { getNoteLabel } from '../../utils/note-utils.ts'
import './octave-range.css'

type RangeChange = (firstOctave: number, octaveCount: number) => void

function button(label: string, text: string): HTMLButtonElement {
  return h('button', { text, attrs: { type: 'button', 'aria-label': label, title: label } })
}

/** Quick control for the visible octave range; changing it never changes octave colors. */
export class OctaveRange {
  private readonly root: HTMLElement
  private readonly lowerButton = button('Desplazar a octavas más graves', '◀')
  private readonly higherButton = button('Desplazar a octavas más agudas', '▶')
  private readonly fewerButton = button('Mostrar menos octavas', '−')
  private readonly moreButton = button('Mostrar más octavas', '+')
  private readonly rangeLabel = h('span', {
    className: 'range-label',
    attrs: { 'aria-live': 'polite' },
  })
  private readonly countLabel = h('span', { className: 'range-count' })
  private firstOctave = 0
  private octaveCount = 0

  constructor(host: HTMLElement, onChange: RangeChange) {
    this.root = h(
      'div',
      { className: 'octave-range' },
      h(
        'div',
        { className: 'range-row' },
        h('span', { className: 'range-title', text: 'Registro' }),
        h(
          'div',
          { className: 'range-control' },
          this.lowerButton,
          this.rangeLabel,
          this.higherButton,
        ),
      ),
      h(
        'div',
        { className: 'range-row' },
        h('span', { className: 'range-title', text: 'Octavas' }),
        h(
          'div',
          { className: 'range-control' },
          this.fewerButton,
          this.countLabel,
          this.moreButton,
        ),
      ),
    )
    host.append(this.root)

    const change = (firstDelta: number, countDelta: number): void => {
      const next = clampKeyboardRange(this.firstOctave + firstDelta, this.octaveCount + countDelta)
      if (next.firstOctave === this.firstOctave && next.octaveCount === this.octaveCount) return
      onChange(next.firstOctave, next.octaveCount)
    }
    this.lowerButton.addEventListener('click', () => change(-1, 0))
    this.higherButton.addEventListener('click', () => change(1, 0))
    this.fewerButton.addEventListener('click', () => change(0, -1))
    this.moreButton.addEventListener('click', () => change(0, 1))
  }

  setSettings(settings: AppSettings): void {
    const { firstOctave, octaveCount } = settings.keyboard
    this.firstOctave = firstOctave
    this.octaveCount = octaveCount
    // Same notation as the keys: first C and last B of the range.
    const notation = { ...settings.notation, showOctave: true }
    const low = (firstOctave + 1) * 12
    this.rangeLabel.textContent = `${getNoteLabel(low, notation)} – ${getNoteLabel(low + octaveCount * 12 - 1, notation)}`
    this.countLabel.textContent = String(octaveCount)

    const atLowest = clampKeyboardRange(firstOctave - 1, octaveCount).firstOctave === firstOctave
    const atHighest = clampKeyboardRange(firstOctave + 1, octaveCount).firstOctave === firstOctave
    const atMinCount = clampKeyboardRange(firstOctave, octaveCount - 1).octaveCount === octaveCount
    const atMaxCount = clampKeyboardRange(firstOctave, octaveCount + 1).octaveCount === octaveCount
    this.lowerButton.disabled = atLowest
    this.higherButton.disabled = atHighest
    this.fewerButton.disabled = atMinCount
    this.moreButton.disabled = atMaxCount
  }

  destroy(): void {
    this.root.remove()
  }
}
