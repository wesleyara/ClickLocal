import { MARKDOWN_EDITOR_PREVIEW_THEMES } from '~/lib/markdown-editor'
import type { MarkdownEditorPreviewTheme, MarkdownEditorSettings } from '~/lib/markdown-editor'

export interface EditorPreferences extends MarkdownEditorSettings {
  previewTheme: MarkdownEditorPreviewTheme
}

export const DEFAULT_EDITOR_PREFERENCES: EditorPreferences = {
  previewTheme: 'claude',
  fontSize: 14,
  lineNumbers: true,
  tabSize: 2,
  wordWrap: true
}

const STORAGE_KEY = 'clicklocal:editor-preferences'

/** Per-browser editor look & feel (preview theme, font size, wrapping…), shared by every editor and preview. */
export function useEditorPreferences() {
  const preferences = useState<EditorPreferences>('editor-preferences', () => ({ ...DEFAULT_EDITOR_PREFERENCES }))

  if (import.meta.client && !useState('editor-preferences-loaded', () => false).value) {
    useState('editor-preferences-loaded').value = true
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<EditorPreferences> | null
      if (saved) {
        const next = { ...DEFAULT_EDITOR_PREFERENCES, ...saved }
        if (!MARKDOWN_EDITOR_PREVIEW_THEMES.includes(next.previewTheme)) next.previewTheme = DEFAULT_EDITOR_PREFERENCES.previewTheme
        preferences.value = next
      }
    } catch {
      // corrupted value: keep the defaults
    }
  }

  function update(patch: Partial<EditorPreferences>) {
    preferences.value = { ...preferences.value, ...patch }
    if (import.meta.client) localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences.value))
  }

  function reset() {
    update({ ...DEFAULT_EDITOR_PREFERENCES })
  }

  const editorSettings = computed<MarkdownEditorSettings>(() => ({
    fontSize: preferences.value.fontSize,
    lineNumbers: preferences.value.lineNumbers,
    tabSize: preferences.value.tabSize,
    wordWrap: preferences.value.wordWrap
  }))

  return { preferences, editorSettings, update, reset }
}
