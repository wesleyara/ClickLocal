import type { Themes } from 'md-editor-v3'

import type { MarkdownEditorPreviewTheme } from './markdown-editor.models'

/** Renderização só-leitura com o mesmo pipeline do editor (mermaid, katex, highlight). */
export interface MarkdownViewProps {
  modelValue: string
  theme?: Themes
  /** Mesmo `previewTheme` do editor (padrão `'claude'`). */
  previewTheme?: MarkdownEditorPreviewTheme
  language?: string
  imageLightbox?: boolean
  /** Blocos ```echarts (baixa o echarts do CDN). */
  echarts?: boolean
}
