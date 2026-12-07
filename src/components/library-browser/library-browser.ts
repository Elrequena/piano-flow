import { descendantIds } from '../../library/library-rules.ts'
import { SongImportError, type Song } from '../../models/song.ts'
import {
  LibraryError,
  ROOT_FOLDER_ID,
  type FolderContents,
  type LibraryEntry,
  type LibraryFolder,
  type LibraryService,
  type LibrarySongInfo,
} from '../../services/library-service.ts'
import { h } from '../../utils/dom-utils.ts'
import { ICONS } from '../../utils/icons.ts'
import { choiceDialog, confirmDialog, promptDialog } from '../dialog/dialog.ts'
import { ACCEPT } from '../file-loader/file-loader.ts'
import { pickFolder } from './folder-picker.ts'
import './library-browser.css'

export type SongChange =
  { kind: 'renamed'; name: string } | { kind: 'content' } | { kind: 'deleted' }

export interface LibraryBrowserHooks {
  importFile: (file: File) => Promise<Song>
  getActiveSongId: () => string | null
  /** Loads the song into the player; rejects with a LibraryError when it cannot be opened. */
  openSong: (songId: string) => Promise<void>
  onSongChanged: (songId: string, change: SongChange) => void
}

type StatusKind = 'info' | 'success' | 'error'

interface MenuItem {
  label: string
  action: () => void
  danger?: boolean
}

const formatDate = (date: Date): string => date.toLocaleDateString('es', { dateStyle: 'medium' })

function describe(error: unknown): string {
  if (error instanceof LibraryError || error instanceof SongImportError) return error.message
  return 'Ocurrió un error inesperado. Inténtalo de nuevo.'
}

/** Simplified file explorer over a LibraryService, shown in a modal dialog. */
export class LibraryBrowser {
  private readonly hooks: LibraryBrowserHooks
  private readonly dialog = h('dialog', {
    className: 'library',
    attrs: { 'aria-label': 'Biblioteca de canciones' },
  })
  private readonly crumbs = h('nav', {
    className: 'library-crumbs',
    attrs: { 'aria-label': 'Ubicación' },
  })
  private readonly list = h('ul', { className: 'library-list' })
  private readonly status = h('p', { className: 'library-status', attrs: { role: 'status' } })
  private readonly upButton = h('button', {
    className: 'library-tool',
    attrs: {
      type: 'button',
      'aria-label': 'Subir a la carpeta superior',
      title: 'Carpeta superior',
    },
  })
  private readonly newFolderButton = h('button', {
    className: 'library-tool',
    text: 'Nueva carpeta',
    attrs: { type: 'button' },
  })
  private readonly uploadButton = h('button', {
    className: 'library-tool',
    text: 'Subir canción',
    attrs: { type: 'button' },
  })
  private readonly menu = h('div', {
    className: 'library-menu',
    attrs: { role: 'menu', hidden: '' },
  })

  private library: LibraryService | null = null
  private currentId = ROOT_FOLDER_ID
  private contents: FolderContents | null = null
  private path: LibraryFolder[] = []
  private busy = false

  constructor(hooks: LibraryBrowserHooks) {
    this.hooks = hooks
    this.upButton.innerHTML = ICONS.up
    const closeButton = h('button', {
      className: 'library-close',
      attrs: { type: 'button', 'aria-label': 'Cerrar biblioteca' },
    })
    closeButton.innerHTML = ICONS.close
    closeButton.addEventListener('click', () => this.close())

    this.dialog.append(
      h('header', { className: 'library-header' }, h('h2', { text: 'Biblioteca' }), closeButton),
      h('div', { className: 'library-toolbar' }, this.upButton, this.crumbs),
      h('div', { className: 'library-actions' }, this.newFolderButton, this.uploadButton),
      this.status,
      this.list,
      this.menu,
    )
    document.body.append(this.dialog)

    this.upButton.addEventListener('click', () => {
      const parentId = this.contents?.folder.parentId
      if (parentId) void this.navigate(parentId)
    })
    this.newFolderButton.addEventListener('click', () => void this.createFolder())
    this.uploadButton.addEventListener('click', () => void this.uploadSong())
    this.dialog.addEventListener('pointerdown', (event) => {
      if (!this.menu.hidden && !this.menu.contains(event.target as Node)) this.hideMenu()
    })
    this.dialog.addEventListener('cancel', (event) => {
      // Escape closes the open menu first, the dialog second.
      if (!this.menu.hidden) {
        event.preventDefault()
        this.hideMenu()
      }
    })
  }

  async open(library: LibraryService): Promise<void> {
    if (this.library !== library) {
      this.library = library
      this.currentId = ROOT_FOLDER_ID
    }
    if (!this.dialog.open) this.dialog.showModal()
    await this.navigate(this.currentId)
  }

  close(): void {
    this.hideMenu()
    if (this.dialog.open) this.dialog.close()
  }

  /** Called when the session ends. */
  reset(): void {
    this.close()
    this.library = null
    this.contents = null
    this.currentId = ROOT_FOLDER_ID
  }

  destroy(): void {
    this.dialog.remove()
  }

  // --- loading --------------------------------------------------------------

  private setBusy(busy: boolean, label = ''): void {
    this.busy = busy
    if (!busy) this.status.querySelector('.spinner')?.remove()
    this.dialog.classList.toggle('is-busy', busy)
    this.dialog.setAttribute('aria-busy', String(busy))
    if (busy) this.setStatus(label, 'info')
  }

  private setStatus(text: string, kind: StatusKind): void {
    this.status.replaceChildren()
    if (this.busy && text) this.status.append(h('span', { className: 'spinner' }), ' ')
    this.status.append(text)
    this.status.dataset.kind = kind
    this.status.setAttribute('role', kind === 'error' ? 'alert' : 'status')
  }

  private async load(folderId: string): Promise<void> {
    if (!this.library) return
    try {
      const [contents, path] = await Promise.all([
        this.library.listFolder(folderId),
        this.library.getPath(folderId),
      ])
      this.contents = contents
      this.path = path
      this.currentId = folderId
    } catch (error) {
      if (
        error instanceof LibraryError &&
        error.code === 'not-found' &&
        folderId !== ROOT_FOLDER_ID
      ) {
        return this.load(ROOT_FOLDER_ID)
      }
      throw error
    }
    this.render()
  }

  private async navigate(folderId: string): Promise<void> {
    if (this.busy) return
    this.setBusy(true, 'Cargando…')
    try {
      await this.load(folderId)
      this.setStatus('', 'info')
    } catch (error) {
      this.setStatus(describe(error), 'error')
    } finally {
      this.setBusy(false)
    }
  }

  /** Runs a library operation with a loading indicator, then refreshes the listing. */
  private async run(label: string, action: () => Promise<string>): Promise<boolean> {
    if (this.busy) return false
    this.setBusy(true, label)
    let message: string
    let failed = false
    try {
      message = await action()
    } catch (error) {
      failed = true
      message = describe(error)
    }
    try {
      await this.load(this.currentId)
    } catch (error) {
      failed = true
      message = describe(error)
    }
    this.setBusy(false)
    this.setStatus(message, failed ? 'error' : 'success')
    return !failed
  }

  // --- rendering ------------------------------------------------------------

  private render(): void {
    const contents = this.contents
    if (!contents) return
    this.upButton.disabled = contents.folder.parentId === null

    this.crumbs.replaceChildren()
    this.path.forEach((folder, index) => {
      const last = index === this.path.length - 1
      const crumb = h('button', {
        className: 'library-crumb',
        text: folder.name,
        attrs: { type: 'button', ...(last ? { 'aria-current': 'location' } : {}) },
      })
      crumb.disabled = last
      crumb.addEventListener('click', () => void this.navigate(folder.id))
      this.crumbs.append(crumb)
      if (!last)
        this.crumbs.append(
          h('span', { className: 'library-sep', text: '›', attrs: { 'aria-hidden': 'true' } }),
        )
    })

    this.list.replaceChildren()
    if (contents.entries.length === 0) {
      this.list.append(
        h('li', {
          className: 'library-empty',
          text: 'Esta carpeta está vacía. Crea una carpeta o sube una canción.',
        }),
      )
      return
    }
    for (const entry of contents.entries) this.list.append(this.renderEntry(entry))
  }

  private renderEntry(entry: LibraryEntry): HTMLElement {
    const isSong = entry.type === 'song'
    const name = isSong ? entry.song.name : entry.folder.name
    const active = isSong && entry.song.id === this.hooks.getActiveSongId()

    const icon = h('span', { className: 'library-icon' })
    icon.innerHTML = isSong ? ICONS.note : ICONS.folder
    const meta = isSong ? formatDate(entry.song.createdAt) : ''
    const main = h(
      'button',
      { className: 'library-item', attrs: { type: 'button' } },
      icon,
      h('span', { className: 'library-name', text: name }),
      h('span', { className: 'library-meta', text: meta }),
    )
    if (active) main.append(h('span', { className: 'library-badge', text: 'Abierta' }))
    main.addEventListener('click', () => {
      if (isSong) void this.openSong(entry.song)
      else void this.navigate(entry.folder.id)
    })

    const more = h('button', {
      className: 'library-more',
      attrs: { type: 'button', 'aria-label': `Acciones de ${name}`, 'aria-haspopup': 'menu' },
    })
    more.innerHTML = ICONS.more
    const items = isSong ? this.songMenu(entry.song) : this.folderMenu(entry.folder)
    more.addEventListener('click', (event) => {
      event.stopPropagation()
      const box = more.getBoundingClientRect()
      this.showMenu(items, box.right, box.bottom)
    })

    const row = h('li', { className: 'library-row' }, main, more)
    row.addEventListener('contextmenu', (event) => {
      event.preventDefault()
      this.showMenu(items, event.clientX, event.clientY)
    })
    return row
  }

  private songMenu(song: LibrarySongInfo): MenuItem[] {
    return [
      { label: 'Abrir', action: () => void this.openSong(song) },
      { label: 'Renombrar', action: () => void this.renameSong(song) },
      { label: 'Reemplazar contenido…', action: () => void this.replaceContent(song) },
      { label: 'Mover a…', action: () => void this.moveSong(song) },
      { label: 'Añadir también a…', action: () => void this.addReference(song) },
      { label: 'Eliminar', danger: true, action: () => void this.deleteSong(song) },
    ]
  }

  private folderMenu(folder: LibraryFolder): MenuItem[] {
    return [
      { label: 'Abrir', action: () => void this.navigate(folder.id) },
      { label: 'Renombrar', action: () => void this.renameFolder(folder) },
      { label: 'Mover a…', action: () => void this.moveFolder(folder) },
      { label: 'Eliminar', danger: true, action: () => void this.deleteFolder(folder) },
    ]
  }

  private showMenu(items: MenuItem[], x: number, y: number): void {
    this.menu.replaceChildren(
      ...items.map((item) => {
        const button = h('button', {
          className: item.danger ? 'library-menu-item danger' : 'library-menu-item',
          text: item.label,
          attrs: { type: 'button', role: 'menuitem' },
        })
        button.addEventListener('click', () => {
          this.hideMenu()
          item.action()
        })
        return button
      }),
    )
    this.menu.hidden = false
    const box = this.menu.getBoundingClientRect()
    this.menu.style.left = `${Math.max(8, Math.min(x - box.width, window.innerWidth - box.width - 8))}px`
    this.menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - box.height - 8))}px`
    this.menu.querySelector<HTMLElement>('button')?.focus()
  }

  private hideMenu(): void {
    this.menu.hidden = true
  }

  // --- songs ----------------------------------------------------------------

  private async openSong(song: LibrarySongInfo): Promise<void> {
    if (this.busy) return
    this.setBusy(true, `Abriendo «${song.name}»…`)
    try {
      await this.hooks.openSong(song.id)
    } catch (error) {
      this.setBusy(false)
      this.setStatus(describe(error), 'error')
      return
    }
    this.setBusy(false)
    this.close()
  }

  private pickFile(): Promise<File | null> {
    return new Promise((resolve) => {
      const input = h('input', { attrs: { type: 'file', accept: ACCEPT } })
      input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true })
      input.addEventListener('cancel', () => resolve(null), { once: true })
      input.click()
    })
  }

  /** Reads and validates a local file; reports problems in the status line. */
  private async readFile(file: File): Promise<Song | null> {
    this.setBusy(true, 'Leyendo archivo…')
    try {
      const song = await this.hooks.importFile(file)
      this.setStatus('', 'info')
      return song
    } catch (error) {
      this.setStatus(`${file.name}: ${describe(error)}`, 'error')
      return null
    } finally {
      this.setBusy(false)
    }
  }

  private async uploadSong(): Promise<void> {
    if (!this.library || this.busy) return
    const file = await this.pickFile()
    if (!file) return
    const song = await this.readFile(file)
    if (!song) return
    const name = await promptDialog({
      title: 'Subir a esta carpeta',
      label: 'Nombre de la canción',
      initial: song.name,
      confirmLabel: 'Guardar',
    })
    if (!name) return
    const library = this.library
    await this.run('Guardando…', async () => {
      await library.addSong(this.currentId, name, song)
      return `«${name}» se guardó en la biblioteca.`
    })
  }

  private async renameSong(song: LibrarySongInfo): Promise<void> {
    const library = this.library
    if (!library) return
    const name = await promptDialog({
      title: 'Renombrar canción',
      label: 'Nuevo nombre',
      initial: song.name,
      confirmLabel: 'Renombrar',
    })
    if (!name || name === song.name) return
    const done = await this.run('Renombrando…', async () => {
      await library.renameSong(song.id, name)
      return 'Canción renombrada.'
    })
    if (done) this.hooks.onSongChanged(song.id, { kind: 'renamed', name })
  }

  private async replaceContent(song: LibrarySongInfo): Promise<void> {
    const library = this.library
    if (!library || this.busy) return
    const file = await this.pickFile()
    if (!file) return
    // Validated first: a bad file never reaches the stored content.
    const next = await this.readFile(file)
    if (!next) return
    const confirmed = await confirmDialog({
      title: 'Reemplazar contenido',
      message: `El contenido musical de «${song.name}» se sustituirá por el de «${file.name}». No se puede deshacer.`,
      confirmLabel: 'Reemplazar',
      danger: true,
    })
    if (!confirmed) return
    const done = await this.run('Actualizando…', async () => {
      await library.replaceSongContent(song.id, next)
      return 'Contenido actualizado.'
    })
    if (done) this.hooks.onSongChanged(song.id, { kind: 'content' })
  }

  private async chooseFolder(options: {
    title: string
    confirmLabel: string
    disabledIds?: ReadonlySet<string>
    initialId?: string
  }): Promise<string | null> {
    const library = this.library
    if (!library) return null
    let folders: LibraryFolder[]
    this.setBusy(true, 'Cargando carpetas…')
    try {
      folders = await library.listAllFolders()
    } catch (error) {
      this.setStatus(describe(error), 'error')
      return null
    } finally {
      this.setBusy(false)
    }
    this.setStatus('', 'info')
    const pick = await pickFolder({
      ...options,
      folders,
      initialId: options.initialId ?? this.currentId,
    })
    return pick?.folderId ?? null
  }

  private async moveSong(song: LibrarySongInfo): Promise<void> {
    const library = this.library
    if (!library) return
    const target = await this.chooseFolder({
      title: `Mover «${song.name}»`,
      confirmLabel: 'Mover aquí',
      disabledIds: new Set([this.currentId]),
    })
    if (!target) return
    const from = this.currentId
    await this.run('Moviendo…', async () => {
      await library.moveSong(song.id, from, target)
      return 'Canción movida.'
    })
  }

  private async addReference(song: LibrarySongInfo): Promise<void> {
    const library = this.library
    if (!library) return
    const target = await this.chooseFolder({
      title: `Añadir «${song.name}» a otra carpeta`,
      confirmLabel: 'Añadir aquí',
      disabledIds: new Set([this.currentId]),
    })
    if (!target) return
    await this.run('Añadiendo…', async () => {
      await library.addSongReference(song.id, target)
      return 'La canción ahora también aparece en esa carpeta.'
    })
  }

  private async deleteSong(song: LibrarySongInfo): Promise<void> {
    const library = this.library
    if (!library || this.busy) return
    this.setBusy(true, 'Comprobando referencias…')
    let folders: LibraryFolder[]
    try {
      folders = await library.findSongFolders(song.id)
    } catch (error) {
      this.setStatus(describe(error), 'error')
      return
    } finally {
      this.setBusy(false)
    }
    this.setStatus('', 'info')

    let removeEverywhere = folders.length <= 1
    if (folders.length > 1) {
      const choice = await choiceDialog({
        title: `Eliminar «${song.name}»`,
        message: `Esta canción está en ${folders.length} carpetas:\n${folders.map((f) => `• ${f.name}`).join('\n')}\n\n¿Qué quieres hacer?`,
        choices: [
          { label: 'Quitar de esta carpeta', value: 'reference' },
          { label: 'Eliminar de la biblioteca', value: 'everywhere', kind: 'danger' },
        ],
      })
      if (choice === null) return
      if (choice === 'reference') {
        const from = this.currentId
        await this.run('Quitando…', async () => {
          await library.removeSongReference(song.id, from)
          return 'La canción se quitó de esta carpeta; sigue en las demás.'
        })
        return
      }
      removeEverywhere = true
    }
    if (!removeEverywhere) return
    const where = folders.length > 1 ? `y de sus ${folders.length} carpetas` : 'de la biblioteca'
    const confirmed = await confirmDialog({
      title: 'Eliminar definitivamente',
      message: `«${song.name}» se eliminará ${where}. No se puede deshacer.`,
      confirmLabel: 'Eliminar',
      danger: true,
    })
    if (!confirmed) return
    const done = await this.run('Eliminando…', async () => {
      await library.deleteSong(song.id)
      return 'Canción eliminada.'
    })
    if (done) this.hooks.onSongChanged(song.id, { kind: 'deleted' })
  }

  // --- folders --------------------------------------------------------------

  private async createFolder(): Promise<void> {
    const library = this.library
    if (!library || this.busy) return
    const name = await promptDialog({
      title: 'Nueva carpeta',
      label: 'Nombre',
      confirmLabel: 'Crear',
    })
    if (!name) return
    await this.run('Creando…', async () => {
      await library.createFolder(this.currentId, name)
      return `Carpeta «${name}» creada.`
    })
  }

  private async renameFolder(folder: LibraryFolder): Promise<void> {
    const library = this.library
    if (!library) return
    const name = await promptDialog({
      title: 'Renombrar carpeta',
      label: 'Nuevo nombre',
      initial: folder.name,
      confirmLabel: 'Renombrar',
    })
    if (!name || name === folder.name) return
    await this.run('Renombrando…', async () => {
      await library.renameFolder(folder.id, name)
      return 'Carpeta renombrada.'
    })
  }

  private async moveFolder(folder: LibraryFolder): Promise<void> {
    const library = this.library
    if (!library || this.busy) return
    this.setBusy(true, 'Cargando carpetas…')
    let folders: LibraryFolder[]
    try {
      folders = await library.listAllFolders()
    } catch (error) {
      this.setStatus(describe(error), 'error')
      return
    } finally {
      this.setBusy(false)
    }
    this.setStatus('', 'info')
    // The folder and everything below it are shown but cannot be chosen: that would be a cycle.
    const pick = await pickFolder({
      title: `Mover «${folder.name}»`,
      confirmLabel: 'Mover aquí',
      folders,
      disabledIds: descendantIds(folders, folder.id),
      initialId: folder.parentId ?? ROOT_FOLDER_ID,
    })
    if (!pick || pick.folderId === folder.parentId) return
    await this.run('Moviendo…', async () => {
      await library.moveFolder(folder.id, pick.folderId)
      return 'Carpeta movida.'
    })
  }

  private async deleteFolder(folder: LibraryFolder): Promise<void> {
    const library = this.library
    if (!library || this.busy) return
    this.setBusy(true, 'Comprobando contenido…')
    let count: number
    try {
      count = (await library.listFolder(folder.id)).entries.length
    } catch (error) {
      this.setStatus(describe(error), 'error')
      return
    } finally {
      this.setBusy(false)
    }
    this.setStatus('', 'info')

    if (count === 0) {
      const confirmed = await confirmDialog({
        title: 'Eliminar carpeta',
        message: `La carpeta «${folder.name}» está vacía y se eliminará.`,
        confirmLabel: 'Eliminar',
        danger: true,
      })
      if (!confirmed) return
      await this.run('Eliminando…', async () => {
        await library.deleteFolder(folder.id, 'require-empty')
        return 'Carpeta eliminada.'
      })
      return
    }

    const parentName = this.path.at(-1)?.name ?? 'la carpeta superior'
    const choice = await choiceDialog({
      title: `Eliminar «${folder.name}»`,
      message: `Contiene ${count} elemento${count === 1 ? '' : 's'}.\nSe moverán a «${parentName}» y solo se eliminará la carpeta. Las canciones no se borran.`,
      choices: [{ label: 'Mover contenido y eliminar', value: 'move', kind: 'danger' }],
    })
    if (choice !== 'move') return
    await this.run('Eliminando…', async () => {
      await library.deleteFolder(folder.id, 'move-to-parent')
      return `Carpeta eliminada; su contenido está en «${parentName}».`
    })
  }
}
