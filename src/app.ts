import { FileLoader } from './components/file-loader/file-loader.ts'
import { OctaveRange } from './components/octave-range/octave-range.ts'
import { PianoKeyboard } from './components/piano-keyboard/piano-keyboard.ts'
import { PianoRoll } from './components/piano-roll/piano-roll.ts'
import { PlaybackControls } from './components/playback-controls/playback-controls.ts'
import { SettingsPanel } from './components/settings-panel/settings-panel.ts'
import { Toast } from './components/toast/toast.ts'
import { clampKeyboardRange, type AppSettings } from './models/app-settings.ts'
import { SongImportError, type Song } from './models/song.ts'
import { IdentityError, type IdentityService } from './services/identity-service.ts'
import { createNoteIndex } from './services/note-index.ts'
import { PlaybackEngine } from './services/playback-engine.ts'
import {
  createDefaultSettings,
  SettingsLoadError,
  type SettingsRepository,
} from './services/settings-repository.ts'
import { importSongFile } from './services/song-importer.ts'
import { h } from './utils/dom-utils.ts'
import { ICONS } from './utils/icons.ts'
import './styles/variables.css'
import './styles/global.css'
import './styles/layout.css'

const SAVE_DELAY_MS = 300
/** 1.0× runs the song at half its written tempo: a comfortable pace for reading tiles. */
const BASE_PLAYBACK_RATE = 0.5
/** Silent run-up before the song, about half a screen of falling time. */
const LEAD_IN_SECONDS = 3
/** Silent pause between laps when looping; the next lap keeps falling without a cut. */
const LOOP_GAP_SECONDS = 2

export class App {
  private readonly root: HTMLElement
  private readonly repository: SettingsRepository
  private readonly identity: IdentityService
  private readonly engine = new PlaybackEngine(
    undefined,
    LEAD_IN_SECONDS,
    BASE_PLAYBACK_RATE,
    LOOP_GAP_SECONDS,
  )
  private readonly songName = h('span', { className: 'song-name' })
  private readonly settingsToggle = h('button', {
    className: 'settings-toggle',
    attrs: {
      type: 'button',
      'aria-label': 'Configuración',
      'aria-expanded': 'false',
      'aria-controls': 'settings-panel',
    },
  })
  private readonly dock = h('div', { className: 'dock' })
  private readonly rollHost = h('div', { className: 'roll-wrap' })
  private readonly workspace = h('main', { className: 'workspace' })

  private toast: Toast | null = null
  private fileLoader: FileLoader | null = null
  private roll: PianoRoll | null = null
  private keyboard: PianoKeyboard | null = null
  private controls: PlaybackControls | null = null
  private octaveRange: OctaveRange | null = null
  private settingsPanel: SettingsPanel | null = null

  private settings: AppSettings = createDefaultSettings()
  private saveTimer: number | undefined
  private frameId = 0
  private lastPosition = -1
  private unsubscribeEngine: (() => void) | null = null
  private unsubscribeIdentity: (() => void) | null = null

  constructor(root: HTMLElement, repository: SettingsRepository, identity: IdentityService) {
    this.root = root
    this.repository = repository
    this.identity = identity
  }

  async start(): Promise<void> {
    this.buildLayout()
    await this.loadSettings()
    this.applySettings(this.settings)
    this.startFrameLoop()
  }

  destroy(): void {
    cancelAnimationFrame(this.frameId)
    window.clearTimeout(this.saveTimer)
    this.unsubscribeEngine?.()
    this.unsubscribeIdentity?.()
    this.fileLoader?.destroy()
    this.roll?.destroy()
    this.keyboard?.destroy()
    this.controls?.destroy()
    this.octaveRange?.destroy()
    this.settingsPanel?.destroy()
    this.toast?.destroy()
    this.root.replaceChildren()
  }

  private buildLayout(): void {
    this.settingsToggle.innerHTML = `${ICONS.settings}<span>Ajustes</span>`
    const headerActions = h('div', { className: 'header-actions' })
    const header = h(
      'header',
      { className: 'app-header' },
      h('h1', { className: 'brand', text: 'Piano Flow' }),
      this.songName,
      headerActions,
    )
    const stage = h('section', { className: 'stage' }, this.rollHost, this.dock)
    this.workspace.append(stage)
    const shell = h('div', { className: 'app' }, header, this.workspace)
    this.root.replaceChildren(shell)

    this.toast = new Toast(shell)
    this.fileLoader = new FileLoader(
      headerActions,
      this.rollHost,
      (file) => void this.openFile(file),
    )
    headerActions.append(this.settingsToggle)

    this.roll = new PianoRoll(this.rollHost)
    this.controls = new PlaybackControls(this.rollHost, this.engine)
    this.keyboard = new PianoKeyboard(this.dock)
    this.settingsPanel = new SettingsPanel(
      this.workspace,
      (next) => this.changeSettings(next),
      createDefaultSettings,
      {
        available: this.identity.available,
        onSignIn: () => void this.signIn(),
        onSignOut: () => void this.identity.signOut(),
      },
    )
    this.unsubscribeIdentity = this.identity.subscribe((user) => this.settingsPanel?.setUser(user))
    this.octaveRange = new OctaveRange(this.settingsPanel.rangeHost, (firstOctave, octaveCount) =>
      this.changeSettings({
        ...this.settings,
        keyboard: clampKeyboardRange(firstOctave, octaveCount),
      }),
    )
    this.setUpFullscreen(headerActions)

    this.settingsToggle.addEventListener('click', () => {
      const open = this.settingsToggle.getAttribute('aria-expanded') !== 'true'
      this.settingsToggle.setAttribute('aria-expanded', String(open))
      this.settingsPanel?.setOpen(open)
    })
    this.unsubscribeEngine = this.engine.subscribe((state) => this.onEngineChange(state.speed))
  }

  /** Header button; hidden where the Fullscreen API is unavailable (e.g. iPhone Safari). */
  private setUpFullscreen(host: HTMLElement): void {
    if (!document.documentElement.requestFullscreen) return
    const button = h('button', {
      className: 'fullscreen-toggle',
      attrs: { type: 'button', 'aria-label': 'Pantalla completa', title: 'Pantalla completa' },
    })
    const refresh = (): void => {
      button.innerHTML = document.fullscreenElement ? ICONS.exitFullscreen : ICONS.fullscreen
    }
    button.addEventListener('click', () => {
      const request = document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen()
      request.catch(() => this.toast?.show('No se pudo activar la pantalla completa.', 'error'))
    })
    document.addEventListener('fullscreenchange', refresh)
    refresh()
    host.prepend(button)
  }

  private async loadSettings(): Promise<void> {
    try {
      this.settings = await this.repository.load()
    } catch (error) {
      this.settings = createDefaultSettings()
      const reason = error instanceof SettingsLoadError ? error.message : 'Error desconocido.'
      this.toast?.show(`${reason} Se usan los ajustes predeterminados.`, 'error')
    }
  }

  private async signIn(): Promise<void> {
    try {
      await this.identity.signIn()
    } catch (error) {
      const message = error instanceof IdentityError ? error.message : 'No se pudo iniciar sesión.'
      this.toast?.show(message, 'error')
    }
  }

  private async openFile(file: File): Promise<void> {
    let song: Song
    try {
      song = await importSongFile(file)
    } catch (error) {
      // The previous song (if any) stays untouched when an import fails.
      const message =
        error instanceof SongImportError ? error.message : 'No se pudo leer el archivo.'
      this.toast?.show(`${file.name}: ${message}`, 'error')
      return
    }
    this.showSong(song)
  }

  private showSong(song: Song): void {
    const index = createNoteIndex(song)
    this.engine.load(song.duration)
    this.roll?.setLoopPeriod(this.engine.loopPeriod)
    this.roll?.setSong(index)
    this.keyboard?.setSong(index)
    this.songName.textContent = song.name
    this.songName.title = song.name
    this.fileLoader?.showEmptyState(false)
    this.lastPosition = -1
  }

  private changeSettings(next: AppSettings): void {
    this.applySettings(next)
    this.scheduleSave()
  }

  private applySettings(settings: AppSettings): void {
    this.settings = settings
    this.roll?.setSettings(settings)
    this.keyboard?.setSettings(settings)
    this.octaveRange?.setSettings(settings)
    this.settingsPanel?.setSettings(settings)
    this.controls?.setRewindInterval(settings.playback.rewindInterval)
    this.engine.setSpeed(settings.playback.fallSpeed)
    this.engine.setLoop(settings.playback.loop)
    this.roll?.setLoopPeriod(this.engine.loopPeriod)
  }

  private onEngineChange(speed: number): void {
    if (speed === this.settings.playback.fallSpeed) return
    this.changeSettings({
      ...this.settings,
      playback: { ...this.settings.playback, fallSpeed: speed },
    })
  }

  private scheduleSave(): void {
    window.clearTimeout(this.saveTimer)
    this.saveTimer = window.setTimeout(() => {
      this.repository.save(this.settings).catch(() => {
        this.toast?.show('No se pudieron guardar las preferencias en este navegador.', 'error')
      })
    }, SAVE_DELAY_MS)
  }

  private startFrameLoop(): void {
    const frame = (): void => {
      this.frameId = requestAnimationFrame(frame)
      const position = this.engine.tick()
      if (position === this.lastPosition) return
      this.lastPosition = position
      this.roll?.render(position)
      this.keyboard?.render(position)
      this.controls?.update(position)
    }
    this.frameId = requestAnimationFrame(frame)
  }
}
