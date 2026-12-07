import { h } from '../../utils/dom-utils.ts'
import { ICONS } from '../../utils/icons.ts'
import './file-loader.css'

export const ACCEPT = '.mid,.midi,.json'

type FileHandler = (file: File) => void

function hasFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes('Files') ?? false
}

/**
 * Header button plus the initial empty state. Files can be picked or dropped
 * anywhere on the window; nothing leaves the browser.
 */
export class FileLoader {
  private readonly onFile: FileHandler
  private readonly input = h('input', {
    className: 'file-input',
    attrs: { type: 'file', accept: ACCEPT, 'aria-label': 'Cargar canción' },
  })
  private readonly emptyState: HTMLElement
  private readonly button: HTMLButtonElement
  private readonly controller = new AbortController()
  private dragDepth = 0

  constructor(headerHost: HTMLElement, stageHost: HTMLElement, onFile: FileHandler) {
    this.onFile = onFile
    this.button = h('button', {
      className: 'load-button',
      attrs: { type: 'button', title: 'Cargar canción', 'aria-label': 'Cargar canción' },
    })
    this.button.innerHTML = `${ICONS.add}<span>Cargar canción</span>`
    headerHost.append(this.button, this.input)

    const chooseButton = h('button', {
      className: 'load-button primary',
      text: 'Elegir archivo',
      attrs: { type: 'button' },
    })
    chooseButton.addEventListener('click', () => this.input.click())
    this.emptyState = h(
      'div',
      { className: 'empty-state' },
      h('h2', { text: 'Practica sin leer partituras' }),
      h('p', {
        text: 'Arrastra aquí un archivo MIDI (.mid, .midi) o JSON de Piano Flow para ver las notas caer sobre el teclado.',
      }),
      chooseButton,
      h('p', {
        className: 'hint',
        text: 'El archivo se procesa en tu navegador; no se sube a ningún servidor.',
      }),
    )
    stageHost.append(this.emptyState)

    this.bindEvents()
  }

  showEmptyState(visible: boolean): void {
    this.emptyState.hidden = !visible
  }

  destroy(): void {
    this.controller.abort()
    this.input.remove()
    this.button.remove()
    this.emptyState.remove()
    document.body.classList.remove('is-dragging')
  }

  private bindEvents(): void {
    const { signal } = this.controller
    this.button.addEventListener('click', () => this.input.click(), { signal })
    this.input.addEventListener(
      'change',
      () => {
        const file = this.input.files?.[0]
        // Reset so choosing the same file twice still triggers `change`.
        this.input.value = ''
        if (file) this.onFile(file)
      },
      { signal },
    )

    window.addEventListener(
      'dragenter',
      (event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        this.dragDepth++
        document.body.classList.add('is-dragging')
      },
      { signal },
    )
    window.addEventListener(
      'dragover',
      (event) => {
        if (hasFiles(event)) event.preventDefault()
      },
      { signal },
    )
    window.addEventListener(
      'dragleave',
      (event) => {
        if (!hasFiles(event)) return
        this.dragDepth = Math.max(0, this.dragDepth - 1)
        if (this.dragDepth === 0) document.body.classList.remove('is-dragging')
      },
      { signal },
    )
    window.addEventListener(
      'drop',
      (event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        this.dragDepth = 0
        document.body.classList.remove('is-dragging')
        const file = event.dataTransfer?.files[0]
        if (file) this.onFile(file)
      },
      { signal },
    )
  }
}
