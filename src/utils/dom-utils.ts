export interface ElementOptions {
  className?: string
  text?: string
  attrs?: Record<string, string>
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: ElementOptions = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  if (options.className) element.className = options.className
  if (options.text) element.textContent = options.text
  for (const [name, value] of Object.entries(options.attrs ?? {})) {
    element.setAttribute(name, value)
  }
  element.append(...children)
  return element
}

export interface CanvasSize {
  width: number
  height: number
  dpr: number
}

/** Keeps the canvas backing store in sync with its CSS size and devicePixelRatio. */
export function observeCanvasSize(
  canvas: HTMLCanvasElement,
  onResize: (size: CanvasSize) => void,
): () => void {
  const observer = new ResizeObserver((entries) => {
    const rect = entries[0].contentRect
    const dpr = window.devicePixelRatio || 1
    const width = Math.max(1, Math.floor(rect.width))
    const height = Math.max(1, Math.floor(rect.height))
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    onResize({ width, height, dpr })
  })
  observer.observe(canvas)
  return () => observer.disconnect()
}

export function getContext2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D no está disponible en este navegador.')
  return context
}
