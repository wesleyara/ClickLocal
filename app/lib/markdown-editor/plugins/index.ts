/** Plugins de exemplo para a toolbar. Use como estão ou como ponto de partida — ver README,
 * seção "Plugins". */
export { calloutsPlugin } from './callouts'
export { copyMarkdownPlugin } from './copy-markdown'
export { dateTimePlugin } from './date-time'
export { emojiPlugin } from './emoji'
export { exportMarkdownPdf, exportPdfPlugin } from './export-pdf'
export type { ExportPdfOptions } from './export-pdf'
export { extraBlocksPlugin } from './extra-blocks'
export {
  formatHeroDate,
  heroPlugin,
  heroTemplate,
  parseHero,
  parseHeroFields,
  renderHeroHtml
} from './hero'
export type { HeroFields, ParsedHero } from './hero'
export { defaultTemplates, templatesPlugin } from './templates'
export { tableEditorPlugin } from './table-editor'
export { textTransformPlugin } from './text-transform'
export { wrap as wrapSelection, text as insertText } from './helpers'
