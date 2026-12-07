import { h } from '../../utils/dom-utils.ts'
import './dialog.css'

export interface DialogButton {
  label: string
  value: string
  kind?: 'primary' | 'danger'
}

export interface DialogOptions {
  title: string
  message?: string
  content?: HTMLElement
  buttons: DialogButton[]
  /** Element to focus when the dialog opens (defaults to the primary button). */
  focus?: HTMLElement
  /** Called before a button other than cancel resolves; return false to keep the dialog open. */
  canSubmit?: () => boolean
}

export const CANCEL_VALUE = 'cancel'

/** Modal dialog built on the native <dialog> element. Resolves with the button value, or null. */
export function openDialog(options: DialogOptions): Promise<string | null> {
  return new Promise((resolve) => {
    const dialog = h('dialog', { className: 'dialog', attrs: { 'aria-label': options.title } })
    const actions = h('div', { className: 'dialog-actions' })
    let result: string | null = null

    const buttons = options.buttons.map((button) => {
      const element = h('button', {
        className: button.kind ? `dialog-button ${button.kind}` : 'dialog-button',
        text: button.label,
        attrs: { type: 'button' },
      })
      element.addEventListener('click', () => {
        if (button.value !== CANCEL_VALUE && options.canSubmit && !options.canSubmit()) return
        result = button.value === CANCEL_VALUE ? null : button.value
        dialog.close()
      })
      return { button, element }
    })
    actions.append(...buttons.map((item) => item.element))

    dialog.append(h('h2', { className: 'dialog-title', text: options.title }))
    if (options.message)
      dialog.append(h('p', { className: 'dialog-message', text: options.message }))
    if (options.content) dialog.append(options.content)
    dialog.append(actions)

    dialog.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return
      event.preventDefault()
      buttons.find((item) => item.button.kind === 'primary')?.element.click()
    })
    dialog.addEventListener('close', () => {
      dialog.remove()
      resolve(result)
    })

    document.body.append(dialog)
    dialog.showModal()
    const primary = buttons.find((item) => item.button.kind === 'primary')?.element
    ;(options.focus ?? primary ?? buttons[0]?.element)?.focus()
  })
}

export async function confirmDialog(options: {
  title: string
  message: string
  confirmLabel: string
  danger?: boolean
}): Promise<boolean> {
  const value = await openDialog({
    title: options.title,
    message: options.message,
    buttons: [
      { label: 'Cancelar', value: CANCEL_VALUE },
      {
        label: options.confirmLabel,
        value: 'confirm',
        kind: options.danger ? 'danger' : 'primary',
      },
    ],
  })
  return value === 'confirm'
}

/** Asks for a line of text. Resolves with the trimmed text, or null if cancelled. */
export async function promptDialog(options: {
  title: string
  label: string
  initial?: string
  confirmLabel: string
  maxLength?: number
}): Promise<string | null> {
  const input = h('input', {
    className: 'dialog-input',
    attrs: {
      type: 'text',
      'aria-label': options.label,
      maxlength: String(options.maxLength ?? 120),
    },
  })
  input.value = options.initial ?? ''
  const content = h(
    'label',
    { className: 'dialog-field' },
    h('span', { text: options.label }),
    input,
  )
  const value = await openDialog({
    title: options.title,
    content,
    focus: input,
    canSubmit: () => input.value.trim().length > 0,
    buttons: [
      { label: 'Cancelar', value: CANCEL_VALUE },
      { label: options.confirmLabel, value: 'ok', kind: 'primary' },
    ],
  })
  if (value === null) return null
  return input.value.trim()
}

/** Offers several explicit actions plus Cancel. Resolves with the chosen value, or null. */
export function choiceDialog(options: {
  title: string
  message: string
  choices: DialogButton[]
}): Promise<string | null> {
  return openDialog({
    title: options.title,
    message: options.message,
    buttons: [{ label: 'Cancelar', value: CANCEL_VALUE }, ...options.choices],
  })
}
