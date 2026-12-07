import type { LibraryFolder } from '../../services/library-service.ts'
import { h } from '../../utils/dom-utils.ts'
import { ICONS } from '../../utils/icons.ts'
import { CANCEL_VALUE, openDialog } from '../dialog/dialog.ts'

export interface FolderPickOptions {
  title: string
  message?: string
  folders: LibraryFolder[]
  /** Folders that cannot be chosen (they stay visible so the hierarchy is clear). */
  disabledIds?: ReadonlySet<string>
  initialId: string
  confirmLabel: string
  /** Also asks for a name (used when saving a song). */
  nameField?: { label: string; initial: string }
}

export interface FolderPick {
  folderId: string
  name: string
}

interface Row {
  folder: LibraryFolder
  depth: number
}

function flatten(folders: LibraryFolder[]): Row[] {
  const children = new Map<string | null, LibraryFolder[]>()
  for (const folder of folders) {
    const siblings = children.get(folder.parentId) ?? []
    siblings.push(folder)
    children.set(folder.parentId, siblings)
  }
  const rows: Row[] = []
  const visit = (parentId: string | null, depth: number): void => {
    const siblings = (children.get(parentId) ?? []).sort((a, b) =>
      a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }),
    )
    for (const folder of siblings) {
      rows.push({ folder, depth })
      visit(folder.id, depth + 1)
    }
  }
  visit(null, 0)
  return rows
}

/** Shows the folder hierarchy and lets the user choose one. Resolves null if cancelled. */
export async function pickFolder(options: FolderPickOptions): Promise<FolderPick | null> {
  const disabled = options.disabledIds ?? new Set<string>()
  let selected = disabled.has(options.initialId) ? '' : options.initialId
  const list = h('div', { className: 'picker-list', attrs: { role: 'listbox' } })
  const buttons = new Map<string, HTMLButtonElement>()

  const refresh = (): void => {
    for (const [id, button] of buttons)
      button.setAttribute('aria-selected', String(id === selected))
  }
  for (const { folder, depth } of flatten(options.folders)) {
    const button = h(
      'button',
      { className: 'picker-row', attrs: { type: 'button', role: 'option' } },
      h('span', { className: 'picker-icon' }),
      h('span', { text: folder.name }),
    )
    button.style.paddingLeft = `${8 + depth * 16}px`
    const icon = button.firstElementChild
    if (icon) icon.innerHTML = ICONS.folder
    button.disabled = disabled.has(folder.id)
    button.addEventListener('click', () => {
      selected = folder.id
      refresh()
    })
    buttons.set(folder.id, button)
    list.append(button)
  }
  refresh()

  const content = h('div', { className: 'picker' })
  const nameInput = options.nameField
    ? h('input', {
        className: 'dialog-input',
        attrs: { type: 'text', 'aria-label': options.nameField.label, maxlength: '120' },
      })
    : null
  if (nameInput && options.nameField) {
    nameInput.value = options.nameField.initial
    content.append(
      h(
        'label',
        { className: 'dialog-field' },
        h('span', { text: options.nameField.label }),
        nameInput,
      ),
      h('span', { className: 'picker-caption', text: 'Carpeta de destino' }),
    )
  }
  content.append(list)

  const value = await openDialog({
    title: options.title,
    message: options.message,
    content,
    focus: nameInput ?? undefined,
    canSubmit: () => selected !== '' && (!nameInput || nameInput.value.trim().length > 0),
    buttons: [
      { label: 'Cancelar', value: CANCEL_VALUE },
      { label: options.confirmLabel, value: 'ok', kind: 'primary' },
    ],
  })
  if (value === null) return null
  return { folderId: selected, name: nameInput?.value.trim() ?? '' }
}
