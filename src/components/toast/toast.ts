import { h } from '../../utils/dom-utils.ts'
import './toast.css'

export type ToastKind = 'error' | 'info'

const DISPLAY_MS = 6000

export class Toast {
  private readonly element = h('div', {
    className: 'toast',
    attrs: { role: 'status', 'aria-live': 'polite', hidden: '' },
  })
  private timer: number | undefined

  constructor(host: HTMLElement) {
    host.append(this.element)
  }

  show(message: string, kind: ToastKind = 'info'): void {
    window.clearTimeout(this.timer)
    this.element.textContent = message
    this.element.dataset.kind = kind
    this.element.setAttribute('role', kind === 'error' ? 'alert' : 'status')
    this.element.hidden = false
    this.timer = window.setTimeout(() => {
      this.element.hidden = true
    }, DISPLAY_MS)
  }

  destroy(): void {
    window.clearTimeout(this.timer)
    this.element.remove()
  }
}
