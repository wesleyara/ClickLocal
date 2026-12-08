import PT_BR from '@vavt/cm-extension/dist/locale/pt-BR'
import hljs from 'highlight.js'
import hljsDark from 'highlight.js/styles/atom-one-dark.css?inline'
import hljsLight from 'highlight.js/styles/atom-one-light.css?inline'
import katex from 'katex'
// Fonte do tema "base" do mermaid 12, que o md-editor usa no modo claro ("Recursive Variable");
// sem ela os diagramas caem em Arial.
import '@fontsource-variable/recursive'
import 'katex/dist/katex.min.css'
/** Configuração global do md-editor-v3. Por padrão ele baixa mermaid, katex, highlight.js, cropper,
 * prettier e echarts de um CDN (unpkg); aqui entregamos as instâncias instaladas via npm (ou
 * desligamos o que não é usado), então o editor funciona offline e na versão que o pacote declara em
 * `dependencies`. É idempotente — pode ser chamado várias vezes. */
import { config } from 'md-editor-v3'
import mermaid from 'mermaid'

import { cardReferencesMarkdownIt } from '../plugins/card-references'
import { heroMarkdownIt } from '../plugins/hero'
import { editorLanguage, settingsExtensions } from './editor-settings'

let configured = false

export function setupMarkdownEditor() {
  if (configured) return
  configured = true

  // O mermaid mede os rótulos na hora de desenhar: com a fonte ainda carregando, o texto sai mais
  // largo que a caixa. Pedimos a fonte já.
  if (typeof document !== 'undefined') void document.fonts?.load('14px "Recursive Variable"')

  config({
    // Mesmo visual do mermaid.live (look `neo`: nós arredondados, sombras suaves). O tema base do
    // md-editor + themeVariables sobrescreveria a paleta neo, então descartamos os dois.
    mermaidConfig: base => ({
      startOnLoad: false,
      theme: base.theme === 'dark' ? 'neo-dark' : 'neo',
      look: 'neo',
      fontFamily: '"Recursive Variable", ui-monospace, Menlo, Consolas, monospace',
      themeVariables: { fontFamily: '"Recursive Variable", ui-monospace, Menlo, Consolas, monospace' },
      // Rótulos SVG são medidos e desenhados com a mesma fonte, então ficam centralizados nos nós.
      htmlLabels: false,
      flowchart: { ...base?.flowchart, htmlLabels: false, curve: 'basis', padding: 16 }
    }),
    // Quebra de linha, números de linha, Tab e tamanho da fonte vêm das opções de cada editor
    // (prop `editorSettings`), em compartments que podem ser trocados sem recriar o CodeMirror.
    codeMirrorExtensions: (extensions, { editorId }) => [
      ...extensions.filter(e => e.type !== 'lineWrapping'),
      ...settingsExtensions(editorId)
    ],
    // Traduções do md-editor-v3 além de en-US/zh-CN; use com `language="pt-BR"`.
    editorConfig: { languageUserDefined: { 'pt-BR': PT_BR } },
    // `![video](url)` vira um <video> reproduzível; uploads de vídeo são inseridos com esse alt.
    markdownItConfig(md, { editorId }) {
      // Frontmatter no topo vira a capa do documento (ver plugins/hero.ts).
      heroMarkdownIt(md, () => editorLanguage(editorId))
      // `#123` vira link para o card (ver plugins/card-references.ts).
      cardReferencesMarkdownIt(md)
      const defaultImage = md.renderer.rules.image
      md.renderer.rules.image = (tokens, idx, options, env, self) => {
        const token = tokens[idx]!
        if (token.content.trim().toLowerCase() === 'video') {
          const src = md.utils.escapeHtml(token.attrGet('src') ?? '')
          return `<video controls preload="metadata" src="${src}" style="max-width:100%"></video>`
        }
        return defaultImage
          ? defaultImage(tokens, idx, options, env, self)
          : self.renderToken(tokens, idx, options)
      }
    },
    editorExtensions: {
      mermaid: { instance: mermaid },
      katex: { instance: katex },
      highlight: { instance: hljs },
      // O cropper só é usado pelo diálogo "recortar imagem" da toolbar nativa do md-editor, que não
      // exibimos (`:toolbars="[]"`). Um stub impede o download do cropperjs pelo CDN.
      // eslint-disable-next-line @typescript-eslint/no-extraneous-class
      cropper: { instance: class CropperStub {} }
    }
  })

  // Com a instância local o md-editor não injeta o CSS do highlight.js, então injetamos o tema
  // "atom" (o mesmo que ele usaria do CDN), com uma variante para cada tema do editor.
  if (typeof document !== 'undefined' && !document.getElementById('mde-hljs-theme')) {
    const style = document.createElement('style')
    style.id = 'mde-hljs-theme'
    style.textContent = `.md-editor:not(.md-editor-dark){${hljsLight}}\n.md-editor-dark{${hljsDark}}`
    document.head.appendChild(style)
  }
}
