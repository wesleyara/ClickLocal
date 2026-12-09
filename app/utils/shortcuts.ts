export interface Shortcut {
  /** Each item is rendered as a `UKbd`; `meta` shows as ⌘ on macOS and Ctrl elsewhere. */
  keys: string[]
  action: string
}

export interface ShortcutGroup {
  title: string
  shortcuts: Shortcut[]
}

/** Single list behind the `?` modal and /docs/atalhos: add new shortcuts here. */
export const shortcutGroups: ShortcutGroup[] = [
  {
    title: 'Em qualquer tela',
    shortcuts: [
      { keys: ['?'], action: 'Mostra esta lista de atalhos' },
      { keys: ['meta', 'K'], action: 'Busca boards e cards' }
    ]
  },
  {
    title: 'No board',
    shortcuts: [
      { keys: ['/'], action: 'Foca o campo de busca' },
      { keys: ['N'], action: 'Novo card (no Kanban, na primeira coluna; também na Lista)' }
    ]
  },
  {
    title: 'Edição de nomes e itens',
    shortcuts: [
      { keys: ['Enter'], action: 'Confirma' },
      { keys: ['Esc'], action: 'Cancela' }
    ]
  },
  {
    title: 'Editor Markdown',
    shortcuts: [
      { keys: ['meta', 'B'], action: 'Negrito' },
      { keys: ['meta', 'I'], action: 'Itálico' },
      { keys: ['meta', 'U'], action: 'Sublinhado' },
      { keys: ['meta', 'shift', 'S'], action: 'Tachado' },
      { keys: ['meta', '1–6'], action: 'Título de nível 1 a 6' },
      { keys: ['meta', 'O'], action: 'Lista numerada' },
      { keys: ['meta', 'L'], action: 'Link' },
      { keys: ['meta', 'shift', 'C'], action: 'Código' },
      { keys: ['meta', 'arrowup'], action: 'Sobrescrito' },
      { keys: ['meta', 'arrowdown'], action: 'Subscrito' },
      { keys: ['meta', 'D'], action: 'Apaga a linha' },
      { keys: ['meta', 'shift', 'F'], action: 'Formata o Markdown' },
      { keys: ['meta', 'S'], action: 'Salva' }
    ]
  }
]
