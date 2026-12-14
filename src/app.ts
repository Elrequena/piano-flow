import { FileLoader } from './components/file-loader/file-loader.ts'
import { LibraryBrowser, type SongChange } from './components/library-browser/library-browser.ts'
import { OctaveRange } from './components/octave-range/octave-range.ts'
import { PianoKeyboard } from './components/piano-keyboard/piano-keyboard.ts'
import { PianoRoll } from './components/piano-roll/piano-roll.ts'
import { PlaybackControls } from './components/playback-controls/playback-controls.ts'
import { SettingsPanel } from './components/settings-panel/settings-panel.ts'
import { Toast } from './components/toast/toast.ts'
import { clampKeyboardRange, type AppSettings } from './models/app-settings.ts'
import { librarySongId, type ActiveSong } from './models/active-song.ts'
import { SongImportError, type Song } from './models/song.ts'
import type { CloudSession, CloudSessionFactory } from './services/cloud-session.ts'
import {
  IdentityError,
  type IdentityService,
  type UserProfile,
} from './services/identity-service.ts'
import { LibraryError } from './services/library-service.ts'
import { createHandLookup } from './services/hand-detection.ts'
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
  /** Always the on-device settings; the active repository is `repository`. */
  private readonly localRepository: SettingsRepository
  private repository: SettingsRepository
  private readonly identity: IdentityService
  private readonly cloudFactory: CloudSessionFactory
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
  private readonly sourceBadge = h('span', { className: 'source-badge', attrs: { hidden: '' } })
  private readonly libraryButton = h('button', {
    className: 'load-button',
    attrs: { type: 'button', hidden: '', title: 'Biblioteca', 'aria-label': 'Biblioteca' },
  })
  private readonly loadingLabel = h('span')
  private readonly loadingOverlay = h(
    'div',
    { className: 'loading-overlay', attrs: { role: 'status', hidden: '' } },
    h('span', { className: 'spinner' }),
    this.loadingLabel,
  )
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
  private libraryBrowser: LibraryBrowser | null = null

  private active: ActiveSong | null = null
  private cloud: CloudSession | null = null
  /** Invalidates in-flight session setups when the user changes. */
  private sessionToken = 0

  private settings: AppSettings = createDefaultSettings()
  private saveTimer: number | undefined
  private frameId = 0
  private lastPosition = -1
  private unsubscribeEngine: (() => void) | null = null
  private unsubscribeIdentity: (() => void) | null = null

  constructor(
    root: HTMLElement,
    repository: SettingsRepository,
    identity: IdentityService,
    cloudFactory: CloudSessionFactory,
  ) {
    this.root = root
    this.localRepository = repository
    this.repository = repository
    this.identity = identity
    this.cloudFactory = cloudFactory
  }

  async start(): Promise<void> {
    this.buildLayout()
    await this.loadSettings()
    this.applySettings(this.settings)
    this.startFrameLoop()
    // After the local settings are in place, so a cloud session can safely replace them.
    this.unsubscribeIdentity = this.identity.subscribe((user) => this.onUserChange(user))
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
    this.libraryBrowser?.destroy()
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
      this.sourceBadge,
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
    this.libraryButton.innerHTML = `${ICONS.folder}<span>Biblioteca</span>`
    headerActions.append(this.libraryButton, this.settingsToggle)
    this.libraryBrowser = new LibraryBrowser({
      importFile: importSongFile,
      getActiveSongId: () => librarySongId(this.active),
      openSong: (songId) => this.openLibrarySong(songId),
      onSongChanged: (songId, change) => this.onLibrarySongChanged(songId, change),
    })
    this.libraryButton.addEventListener('click', () => {
      if (this.cloud) void this.libraryBrowser?.open(this.cloud.library)
    })

    this.rollHost.append(this.loadingOverlay)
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

  private setLoading(label: string | null): void {
    this.loadingOverlay.hidden = label === null
    this.loadingLabel.textContent = label ?? ''
  }

  private async openFile(file: File): Promise<void> {
    let song: Song
    this.setLoading(`Cargando ${file.name}…`)
    try {
      song = await importSongFile(file)
    } catch (error) {
      // The previous song (if any) stays untouched when an import fails.
      const message =
        error instanceof SongImportError ? error.message : 'No se pudo leer el archivo.'
      this.toast?.show(`${file.name}: ${message}`, 'error')
      return
    } finally {
      this.setLoading(null)
    }
    this.showSong(song, { type: 'local' })
  }

  // --- cloud session ------------------------------------------------------------

  private onUserChange(user: UserProfile | null): void {
    this.settingsPanel?.setUser(user)
    const token = ++this.sessionToken
    if (user && this.cloudFactory.available) void this.startCloudSession(user.userId, token)
    else void this.endCloudSession()
  }

  private async startCloudSession(userId: string, token: number): Promise<void> {
    try {
      const session = await this.cloudFactory.open(userId)
      if (token !== this.sessionToken) return
      await this.flushSave()
      // Remote settings are read before they become the active repository, so a failed
      // read can never lead to local values being written over them.
      const remoteSettings =
        session.settingsMigration.status === 'failed' ? null : await session.settings.load()
      if (token !== this.sessionToken) return

      this.cloud = session
      if (remoteSettings) {
        this.repository = session.settings
        this.applySettings(remoteSettings)
      } else {
        this.toast?.show(
          'No se pudieron migrar tus ajustes a la nube. Se conservan los locales y se reintentará al iniciar sesión.',
          'error',
        )
      }
      this.updateSongUi()
    } catch {
      if (token !== this.sessionToken) return
      this.toast?.show(
        'No se pudo conectar con tu biblioteca. Sigues trabajando en local.',
        'error',
      )
    }
  }

  private async endCloudSession(): Promise<void> {
    if (!this.cloud && this.repository === this.localRepository) {
      this.updateSongUi()
      return
    }
    await this.flushSave()
    this.cloud = null
    this.libraryBrowser?.reset()
    this.repository = this.localRepository
    await this.loadSettings()
    this.applySettings(this.settings)
    // The loaded song keeps playing, but it no longer belongs to a library the user can reach.
    if (this.active) this.active.source = { type: 'local' }
    this.updateSongUi()
  }

  // --- active song --------------------------------------------------------------

  private updateSongUi(): void {
    const active = this.active
    const signedIn = this.cloud !== null
    this.libraryButton.hidden = !signedIn
    this.sourceBadge.hidden = !(signedIn && active)
    this.sourceBadge.textContent = active?.source.type === 'library' ? 'Biblioteca' : 'Local'
    this.sourceBadge.dataset.source = active?.source.type ?? ''
    this.sourceBadge.title =
      active?.source.type === 'library'
        ? 'Guardada en tu biblioteca'
        : 'Cargada desde este dispositivo; aún no está en tu biblioteca'
    this.songName.textContent = active?.song.name ?? ''
    this.songName.title = active?.song.name ?? ''
  }

  private async openLibrarySong(songId: string): Promise<void> {
    const cloud = this.cloud
    if (!cloud) throw new LibraryError('failed', 'Inicia sesión para abrir tu biblioteca.')
    this.setLoading('Abriendo canción…')
    let song: Song
    try {
      song = await cloud.library.openSong(songId)
    } finally {
      this.setLoading(null)
    }
    if (this.cloud === cloud) this.showSong(song, { type: 'library', songId })
  }

  private onLibrarySongChanged(songId: string, change: SongChange): void {
    const active = this.active
    if (!active || librarySongId(active) !== songId) return
    if (change.kind === 'renamed') {
      active.song = { ...active.song, name: change.name }
    } else if (change.kind === 'deleted') {
      active.source = { type: 'local' }
    } else {
      void this.openLibrarySong(songId).catch(() =>
        this.toast?.show('No se pudo recargar la canción actualizada.', 'error'),
      )
    }
    this.updateSongUi()
  }

  private showSong(song: Song, source: ActiveSong['source']): void {
    this.active = { song, source }
    const index = createNoteIndex(song)
    this.engine.load(song.duration)
    this.roll?.setLoopPeriod(this.engine.loopPeriod)
    this.roll?.setSong(index)
    this.keyboard?.setSong(index)
    const hands = createHandLookup(song.hands)
    this.roll?.setHands(hands)
    this.roll?.setHandFilter('both')
    this.settingsPanel?.setHands(
      hands !== null,
      (enabled) => this.roll?.setHands(enabled ? hands : null),
      (filter) => this.roll?.setHandFilter(filter),
    )
    this.updateSongUi()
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
    this.saveTimer = window.setTimeout(() => void this.flushSave(), SAVE_DELAY_MS)
  }

  /** Writes pending settings now (to the repository active at this moment). */
  private async flushSave(): Promise<void> {
    if (this.saveTimer === undefined) return
    window.clearTimeout(this.saveTimer)
    this.saveTimer = undefined
    try {
      await this.repository.save(this.settings)
    } catch {
      this.toast?.show('No se pudieron guardar las preferencias.', 'error')
    }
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
