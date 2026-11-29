import type { PlaybackEngine, PlaybackState } from '../../services/playback-engine.ts'
import { h } from '../../utils/dom-utils.ts'
import { ICONS } from '../../utils/icons.ts'
import { formatTime } from '../../utils/time-utils.ts'
import './playback-controls.css'

const PROGRESS_STEPS = 1000
const AWAKE_MS = 3000

function iconButton(label: string, icon: string, extraClass = ''): HTMLButtonElement {
  const button = h('button', {
    className: `icon-button ${extraClass}`.trim(),
    attrs: { type: 'button', 'aria-label': label, title: label },
  })
  button.innerHTML = icon
  return button
}

export class PlaybackControls {
  private readonly engine: PlaybackEngine
  private readonly root: HTMLElement
  private readonly restartButton = iconButton('Reiniciar', ICONS.restart)
  private readonly backButton = iconButton('Retroceder', ICONS.back)
  private readonly playButton = iconButton('Reproducir', ICONS.play, 'primary')
  private readonly forwardButton = iconButton('Avanzar', ICONS.forward)
  private readonly slowerButton = h('button', {
    className: 'step-button',
    text: '−',
    attrs: { type: 'button', 'aria-label': 'Disminuir velocidad' },
  })
  private readonly fasterButton = h('button', {
    className: 'step-button',
    text: '+',
    attrs: { type: 'button', 'aria-label': 'Aumentar velocidad' },
  })
  private readonly speedLabel = h('span', {
    className: 'speed-value',
    attrs: { 'aria-live': 'polite' },
  })
  private readonly skipLabel = h('span', { className: 'skip-label' })
  private readonly currentTime = h('span', { className: 'time', text: '0:00' })
  private readonly totalTime = h('span', { className: 'time', text: '0:00' })
  private readonly progress = h('input', {
    className: 'progress',
    attrs: {
      type: 'range',
      min: '0',
      max: String(PROGRESS_STEPS),
      step: '1',
      value: '0',
      'aria-label': 'Posición de la canción',
    },
  })
  private readonly unsubscribe: () => void
  private rewindInterval = 5
  private duration = 0
  private lastLabel = ''
  private wakeTimer: number | undefined
  private readonly keys = new AbortController()

  constructor(host: HTMLElement, engine: PlaybackEngine) {
    this.engine = engine
    this.root = h(
      'div',
      { className: 'playback-controls' },
      h('div', { className: 'progress-row' }, this.currentTime, this.progress, this.totalTime),
      h(
        'div',
        { className: 'buttons-row' },
        h(
          'div',
          { className: 'transport' },
          this.restartButton,
          this.backButton,
          this.playButton,
          this.forwardButton,
          this.skipLabel,
        ),
        h(
          'div',
          { className: 'speed', attrs: { role: 'group', 'aria-label': 'Velocidad de caída' } },
          this.slowerButton,
          this.speedLabel,
          this.fasterButton,
        ),
      ),
    )
    host.append(this.root)
    this.bindEvents()
    this.bindKeys()
    this.unsubscribe = engine.subscribe((state) => this.sync(state))
    this.sync(engine.state)
  }

  setRewindInterval(seconds: number): void {
    this.rewindInterval = seconds
    this.skipLabel.textContent = `${seconds}s`
  }

  /** Called every frame while the position changes. */
  update(position: number): void {
    const label = formatTime(position)
    if (label !== this.lastLabel) {
      this.lastLabel = label
      this.currentTime.textContent = label
    }
    this.progress.value = String(
      this.duration > 0 ? Math.round((position / this.duration) * PROGRESS_STEPS) : 0,
    )
  }

  /** Shows the floating controls for a few seconds (touch or keyboard use). */
  wake(): void {
    this.root.classList.add('is-awake')
    window.clearTimeout(this.wakeTimer)
    this.wakeTimer = window.setTimeout(() => this.root.classList.remove('is-awake'), AWAKE_MS)
  }

  destroy(): void {
    this.keys.abort()
    window.clearTimeout(this.wakeTimer)
    this.unsubscribe()
    this.root.remove()
  }

  private bindEvents(): void {
    const { engine } = this
    this.playButton.addEventListener('click', () => engine.toggle())
    this.restartButton.addEventListener('click', () => engine.restart())
    this.backButton.addEventListener('click', () => engine.skip(-this.rewindInterval))
    this.forwardButton.addEventListener('click', () => engine.skip(this.rewindInterval))
    this.slowerButton.addEventListener('click', () => engine.stepSpeed(-1))
    this.fasterButton.addEventListener('click', () => engine.stepSpeed(1))
    this.progress.addEventListener('input', () => {
      engine.seek((Number(this.progress.value) / PROGRESS_STEPS) * this.duration)
    })
  }

  /** YouTube-style shortcuts: j = back, k = play/pause, l = forward. */
  private bindKeys(): void {
    window.addEventListener(
      'keydown',
      (event) => {
        const target = event.target
        if (target instanceof HTMLInputElement && target.type !== 'range') return
        if (target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return
        if (event.ctrlKey || event.metaKey || event.altKey || this.duration <= 0) return
        const key = event.key.toLowerCase()
        if (key === 'j') this.engine.skip(-this.rewindInterval)
        else if (key === 'l') this.engine.skip(this.rewindInterval)
        else if (key === 'k') this.engine.toggle()
        else return
        this.wake()
      },
      { signal: this.keys.signal },
    )
  }

  private sync(state: PlaybackState): void {
    this.duration = state.duration
    const hasSong = state.duration > 0
    this.root.hidden = !hasSong
    this.totalTime.textContent = formatTime(state.duration)
    this.speedLabel.textContent = `${state.speed.toFixed(1)}×`
    this.root.classList.toggle('is-paused', !state.playing)
    this.playButton.innerHTML = state.playing ? ICONS.pause : ICONS.play
    this.playButton.setAttribute('aria-label', state.playing ? 'Pausar' : 'Reproducir')
    this.playButton.title = state.playing ? 'Pausar' : 'Reproducir'
    for (const control of [
      this.restartButton,
      this.backButton,
      this.playButton,
      this.forwardButton,
      this.progress,
    ]) {
      control.disabled = !hasSong
    }
    this.update(state.position)
  }
}
