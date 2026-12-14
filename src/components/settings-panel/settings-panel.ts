import {
  MAX_CUSTOM_LABEL_LENGTH,
  MAX_OCTAVE,
  MAX_REWIND_INTERVAL,
  MIN_OCTAVE,
  MIN_REWIND_INTERVAL,
  type AppSettings,
  type NotationType,
} from '../../models/app-settings.ts'
import { getOctaveColor } from '../../utils/color-utils.ts'
import { h } from '../../utils/dom-utils.ts'
import { HAND_ICONS, ICONS } from '../../utils/icons.ts'
import type { UserProfile } from '../../services/identity-service.ts'
import { SOLFEGE_NAMES } from '../../utils/note-utils.ts'
import './settings-panel.css'

type SettingsChange = (next: AppSettings) => void

export type HandFilter = 'both' | 'right' | 'left'

export interface AccountActions {
  /** When false the account section is not shown at all. */
  available: boolean
  onSignIn: () => void
  onSignOut: () => void
}

const NOTATION_OPTIONS: ReadonlyArray<{ type: NotationType; label: string }> = [
  { type: 'solfege', label: 'Solfeo (Do Re Mi…)' },
  { type: 'letters', label: 'Anglosajona (C D E…)' },
  { type: 'scale-numbers', label: 'Grados de escala (1 2 3…)' },
  { type: 'custom', label: 'Personalizada' },
]

function labeled(text: string, control: HTMLElement, extraClass = ''): HTMLLabelElement {
  return h('label', { className: `field ${extraClass}`.trim() }, h('span', { text }), control)
}

/** Label on the left, switch on the right. */
function switchRow(text: string, input: HTMLInputElement, icon?: string): HTMLLabelElement {
  input.className = 'switch'
  input.setAttribute('role', 'switch')
  const label = h('span', { className: 'switch-label' })
  if (icon) {
    const iconEl = h('span', { className: 'switch-icon' })
    iconEl.innerHTML = icon
    label.append(iconEl)
  }
  label.append(h('span', { text }))
  return h('label', { className: 'field switch-row' }, label, input)
}

function section(title: string, ...children: HTMLElement[]): HTMLElement {
  return h('section', { className: 'settings-section' }, h('h3', { text: title }), ...children)
}

export class SettingsPanel {
  private readonly root: HTMLElement
  private readonly onChange: SettingsChange
  private settings: AppSettings | null = null

  private readonly rewindInput = h('input', {
    attrs: {
      type: 'number',
      min: String(MIN_REWIND_INTERVAL),
      max: String(MAX_REWIND_INTERVAL),
      step: '1',
    },
  })
  private readonly handsInput = h('input', { attrs: { type: 'checkbox', checked: '' } })
  private readonly handsRow: HTMLElement
  private onHandsChange: (enabled: boolean) => void = () => {}
  private onHandFilterChange: (filter: HandFilter) => void = () => {}
  private readonly handFilter = h('div', {
    className: 'hand-variants',
    attrs: { role: 'group', 'aria-label': 'Manos visibles' },
  })
  private readonly handFilterButtons = new Map<HandFilter, HTMLButtonElement[]>()
  private readonly loopInput = h('input', { attrs: { type: 'checkbox' } })
  /** Container where the app mounts the octave-range control. */
  readonly rangeHost = h('div', { className: 'range-host' })
  private readonly notationSelect = h('select')
  private readonly showOctaveInput = h('input', { attrs: { type: 'checkbox' } })
  private readonly customGrid = h('div', { className: 'custom-grid' })
  private readonly colorInputs = new Map<number, HTMLInputElement>()
  private readonly colorItems = new Map<number, HTMLElement>()
  private readonly customInputs: HTMLInputElement[] = []
  private readonly resetButton = h('button', {
    text: 'Restablecer ajustes',
    attrs: { type: 'button' },
  })

  private readonly accountSection: HTMLElement
  private readonly accountHost = h('div', { className: 'account' })
  private readonly accountActions: AccountActions

  constructor(
    host: HTMLElement,
    onChange: SettingsChange,
    createDefaults: () => AppSettings,
    accountActions: AccountActions,
  ) {
    this.onChange = onChange
    this.accountActions = accountActions
    this.accountSection = section('Cuenta', this.accountHost)
    this.accountSection.hidden = !accountActions.available
    this.setUser(null)
    this.buildOptions()
    this.handsRow = h(
      'div',
      { className: 'hands-block' },
      switchRow('Distinguir manos', this.handsInput),
      this.handFilter,
    )
    this.handsRow.hidden = true
    this.buildHandFilter()
    this.handsInput.addEventListener('change', () => {
      this.handFilter.hidden = !this.handsInput.checked
      this.onHandsChange(this.handsInput.checked)
    })

    const colorGrid = h('div', { className: 'color-grid' })
    for (let octave = MIN_OCTAVE; octave <= MAX_OCTAVE; octave++) {
      const input = h('input', {
        attrs: { type: 'color', 'aria-label': `Color de la octava ${octave}` },
      })
      input.addEventListener('input', () =>
        this.update((draft) => (draft.octaveColors[octave] = input.value)),
      )
      this.colorInputs.set(octave, input)
      const item = h(
        'label',
        { className: 'color-item' },
        input,
        h('span', { text: `Oct. ${octave}` }),
      )
      this.colorItems.set(octave, item)
      colorGrid.append(item)
    }

    for (let pitchClass = 0; pitchClass < 12; pitchClass++) {
      const input = h('input', {
        attrs: {
          type: 'text',
          maxlength: String(MAX_CUSTOM_LABEL_LENGTH),
          'aria-label': `Etiqueta de ${SOLFEGE_NAMES[pitchClass]}`,
        },
      })
      input.addEventListener('input', () => {
        const value = input.value.trim()
        if (!value) return
        this.update((draft) => (draft.notation.customLabels[pitchClass] = value))
      })
      // An empty label is not allowed: restore the stored one when leaving the field.
      input.addEventListener('blur', () => this.syncFields())
      this.customInputs.push(input)
      this.customGrid.append(
        h(
          'label',
          { className: 'custom-item' },
          h('span', { text: SOLFEGE_NAMES[pitchClass] }),
          input,
        ),
      )
    }

    this.root = h(
      'aside',
      {
        className: 'settings-panel',
        attrs: { id: 'settings-panel', 'aria-label': 'Configuración', hidden: '' },
      },
      this.accountSection,
      section(
        'Reproducción',
        switchRow('Repetir en bucle', this.loopInput, ICONS.loop),
        labeled('Segundos al avanzar / retroceder', this.rewindInput, 'switch-row'),
        this.handsRow,
      ),
      section('Teclado y registro', this.rangeHost),
      section('Colores por octava', colorGrid),
      section(
        'Notación',
        labeled('Sistema', this.notationSelect),
        switchRow('Mostrar octava', this.showOctaveInput),
        this.customGrid,
      ),
      this.resetButton,
    )
    host.append(this.root)

    this.bindEvents(createDefaults)
  }

  get element(): HTMLElement {
    return this.root
  }

  setOpen(open: boolean): void {
    this.root.hidden = !open
  }

  setSettings(settings: AppSettings): void {
    this.settings = settings
    this.syncFields()
  }

  /** The switch exists only for songs whose hands were identified; it starts on. */
  setHands(
    available: boolean,
    onChange: (enabled: boolean) => void,
    onFilterChange: (filter: HandFilter) => void,
  ): void {
    this.handsRow.hidden = !available
    this.handsInput.checked = true
    this.handFilter.hidden = false
    this.onHandsChange = onChange
    this.onHandFilterChange = onFilterChange
    this.selectHandFilter('both')
  }

  private buildHandFilter(): void {
    const options: ReadonlyArray<{ value: HandFilter; label: string }> = [
      { value: 'left', label: 'Solo mano izquierda' },
      { value: 'both', label: 'Ambas manos' },
      { value: 'right', label: 'Solo mano derecha' },
    ]
    {
      const row = h('div', { className: 'hand-filter' })
      for (const option of options) {
        const button = h('button', {
          className: 'hand-filter-button',
          attrs: { type: 'button', 'aria-label': option.label, title: option.label },
        })
        button.innerHTML = HAND_ICONS[option.value]
        button.addEventListener('click', () => {
          this.selectHandFilter(option.value)
          this.onHandFilterChange(option.value)
        })
        this.handFilterButtons.set(option.value, [
          ...(this.handFilterButtons.get(option.value) ?? []),
          button,
        ])
        row.append(button)
      }
      this.handFilter.append(row)
    }
    this.selectHandFilter('both')
  }

  private selectHandFilter(selected: HandFilter): void {
    for (const [value, buttons] of this.handFilterButtons) {
      for (const button of buttons) button.setAttribute('aria-pressed', String(value === selected))
    }
  }

  /** Shows the sign-in button, or the user's name and thumbnail once signed in. */
  setUser(user: UserProfile | null): void {
    if (!user) {
      const signIn = h('button', {
        className: 'account-sign-in',
        text: 'Inicio de sesión',
        attrs: { type: 'button' },
      })
      signIn.addEventListener('click', () => this.accountActions.onSignIn())
      this.accountHost.replaceChildren(signIn)
      return
    }
    const avatar = user.photoUrl
      ? h('img', {
          className: 'account-avatar',
          attrs: { src: user.photoUrl, alt: '', referrerpolicy: 'no-referrer' },
        })
      : h('span', {
          className: 'account-avatar account-avatar-fallback',
          text: user.name.charAt(0).toUpperCase(),
          attrs: { 'aria-hidden': 'true' },
        })
    const signOut = h('button', {
      className: 'account-sign-out',
      text: 'Salir',
      attrs: { type: 'button' },
    })
    signOut.addEventListener('click', () => this.accountActions.onSignOut())
    this.accountHost.replaceChildren(
      avatar,
      h('span', { className: 'account-name', text: user.name }),
      signOut,
    )
  }

  destroy(): void {
    this.root.remove()
  }

  private buildOptions(): void {
    for (const option of NOTATION_OPTIONS) {
      this.notationSelect.append(h('option', { text: option.label, attrs: { value: option.type } }))
    }
  }

  private bindEvents(createDefaults: () => AppSettings): void {
    this.notationSelect.addEventListener('change', () =>
      this.update((draft) => (draft.notation.type = this.notationSelect.value as NotationType)),
    )
    this.loopInput.addEventListener('change', () =>
      this.update((draft) => (draft.playback.loop = this.loopInput.checked)),
    )
    this.showOctaveInput.addEventListener('change', () =>
      this.update((draft) => (draft.notation.showOctave = this.showOctaveInput.checked)),
    )
    this.rewindInput.addEventListener('change', () => {
      const seconds = Math.round(Number(this.rewindInput.value))
      if (
        Number.isFinite(seconds) &&
        seconds >= MIN_REWIND_INTERVAL &&
        seconds <= MAX_REWIND_INTERVAL
      ) {
        this.update((draft) => (draft.playback.rewindInterval = seconds))
      }
      this.syncFields()
    })
    this.resetButton.addEventListener('click', () => {
      if (window.confirm('¿Restablecer colores, notación y teclado a los valores originales?')) {
        this.onChange(createDefaults())
      }
    })
  }

  private update(mutate: (draft: AppSettings) => void): void {
    if (!this.settings) return
    const draft = structuredClone(this.settings)
    mutate(draft)
    this.onChange(draft)
  }

  /** Updates existing inputs in place so typing and color dragging are never interrupted. */
  private syncFields(): void {
    const settings = this.settings
    if (!settings) return
    const { notation } = settings

    for (const [octave, input] of this.colorInputs) {
      const color = getOctaveColor(settings.octaveColors, octave)
      if (input.value !== color) input.value = color
    }
    // Only octaves on the keyboard are shown; the others keep their saved color.
    const { firstOctave, octaveCount } = settings.keyboard
    for (const [octave, item] of this.colorItems) {
      item.hidden = octave < firstOctave || octave > firstOctave + octaveCount - 1
    }
    this.notationSelect.value = notation.type
    this.loopInput.checked = settings.playback.loop
    this.showOctaveInput.checked = notation.showOctave
    this.customGrid.hidden = notation.type !== 'custom'
    this.customInputs.forEach((input, pitchClass) => {
      const label = notation.customLabels[pitchClass]
      if (document.activeElement !== input && input.value !== label) input.value = label
    })
    this.rewindInput.value = String(settings.playback.rewindInterval)
  }
}
