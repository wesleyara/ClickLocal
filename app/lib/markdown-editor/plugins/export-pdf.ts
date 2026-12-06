import { FileDown } from '@lucide/vue'

import { getMessages } from '../utils/i18n'
import { fillDiagrams, pdfDocument, pdfFileName, renderPdfBody } from '../utils/pdf-document'
import { defineToolbarPlugin } from '../utils/toolbar'
import { parseHero, renderHeroHtml } from './hero'

/** Opções da exportação. Funções são lidas na hora de exportar. */
export interface ExportPdfOptions {
  /** Nome do PDF e texto do rodapé quando o documento não tem hero (com hero, vale o título dele). */
  title?: () => string | undefined
}

/**
 * Exporta o Markdown como PDF: renderiza o conteúdo (código colorido, diagramas mermaid como SVG,
 * fórmulas KaTeX em MathML) num documento de impressão (`utils/pdf-document.ts`) e abre o diálogo de
 * impressão do navegador a partir de um iframe oculto e isolado (sem scripts), onde "Salvar como PDF"
 * grava o arquivo. Texto vetorial, as fontes do app, A4 com números de página. highlight.js, katex
 * e mermaid são carregados sob demanda.
 */
export async function exportMarkdownPdf(
  markdown: string,
  doc: { lang: string, title?: string }
): Promise<void> {
  const [{ default: hljs }, { default: katex }] = await Promise.all([
    import('highlight.js'),
    import('katex')
  ])
  // O hero (frontmatter do topo) vira a capa; o título dele tem precedência sobre o recebido.
  const { body: content, hero } = parseHero(markdown)
  const title = hero?.title ?? doc.title
  const heroHtml = hero ? renderHeroHtml({ ...hero, title }, doc.lang) : undefined
  const body = renderPdfBody(content, {
    highlight: (code, lang) =>
      hljs.getLanguage(lang)
        ? hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
        : null,
    math: (tex, displayMode) => {
      try {
        // MathML não precisa do CSS nem das fontes do KaTeX dentro do iframe.
        return katex.renderToString(tex, { displayMode, output: 'mathml', throwOnError: true })
      } catch {
        return null
      }
    }
  })
  const svgs = body.diagrams.length ? await drawDiagrams(body.diagrams) : []
  const html = pdfDocument({
    ...doc,
    bodyHtml: fillDiagrams(body, svgs),
    fontFaces: appFontFaces(),
    heroHtml,
    title
  })
  await printHtml(html, pdfFileName(title) || document.title)
}

/** Botão "Exportar como PDF" da toolbar. */
export function exportPdfPlugin(options: ExportPdfOptions = {}) {
  let exporting = false
  return defineToolbarPlugin({
    name: 'export-pdf',
    buttons: [
      {
        key: 'export-pdf',
        title: 'Export as PDF',
        icon: FileDown,
        onClick: async ({ getLanguage, getValue }) => {
          if (exporting) return
          const markdown = getValue()
          const messages = getMessages(getLanguage())
          if (!markdown.trim()) {
            window.alert(messages.exportPdfEmpty)
            return
          }
          exporting = true
          try {
            await exportMarkdownPdf(markdown, {
              lang: getLanguage(),
              title: options.title?.()
            })
          } catch (error) {
            console.error(error)
            window.alert(messages.exportPdfFailed)
          } finally {
            exporting = false
          }
        }
      }
    ]
  })
}

/** A config clara que o md-editor-v3 passa ao mermaid (tema "base" com estas variáveis). */
const LIGHT_INIT = JSON.stringify({
  theme: 'base',
  themeVariables: {
    background: '#ffffff',
    primaryColor: '#ffffff',
    primaryTextColor: '#1f2329',
    primaryBorderColor: '#b7c0cc',
    secondaryColor: '#f7f8fa',
    tertiaryColor: '#f7f8fa',
    lineColor: '#596273',
    edgeLabelBackground: '#ffffff',
    clusterBkg: '#ffffff',
    clusterBorder: '#b7c0cc'
  }
})

async function drawDiagrams(sources: string[]): Promise<(null | string)[]> {
  const { default: mermaid } = await import('mermaid')
  const out: (null | string)[] = []
  for (const [i, source] of sources.entries()) {
    const id = `mde-pdf-diagram-${Date.now()}-${i}`
    try {
      // Mesmo visual do preview no modo claro (a config que o md-editor aplicou ao mermaid). Com o
      // editor no escuro, a diretiva troca só este diagrama pela config clara do md-editor.
      const dark = mermaid.mermaidAPI.getConfig().theme === 'dark'
      const { svg } = await mermaid.render(
        id,
        dark ? `%%{init: ${LIGHT_INIT}}%%\n${source}` : source
      )
      out.push(svg)
    } catch {
      out.push(null)
    } finally {
      document.getElementById(id)?.remove()
      document.getElementById(`d${id}`)?.remove()
    }
  }
  return out
}

/** As regras `@font-face` que o app carregou (Inter, JetBrains Mono e a Recursive do mermaid). */
function appFontFaces(): string {
  const rules: string[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    let list: CSSRuleList
    try {
      list = sheet.cssRules
    } catch {
      continue // folha de outra origem
    }
    for (const rule of Array.from(list)) {
      if (
        rule instanceof CSSFontFaceRule
        && /inter|jetbrains|recursive/i.test(rule.style.getPropertyValue('font-family'))
      ) {
        rules.push(rule.cssText)
      }
    }
  }
  return rules.join('\n')
}

let pending: (() => void) | null = null

function printHtml(html: string, title: string): Promise<void> {
  pending?.()
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals')
    frame.setAttribute('aria-hidden', 'true')
    frame.tabIndex = -1
    frame.style.cssText
      = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
    const pageTitle = document.title
    let done = false
    const cleanup = () => {
      if (done) return
      done = true
      pending = null
      document.title = pageTitle
      frame.remove()
    }
    pending = cleanup
    frame.addEventListener(
      'load',
      async () => {
        try {
          const win = frame.contentWindow
          const fdoc = frame.contentDocument
          if (!win || !fdoc) throw new Error('print frame unavailable')
          await Promise.race([Promise.all([fdoc.fonts.ready, imagesLoaded(fdoc)]), wait(5000)])
          // Os navegadores dão ao PDF o título do documento de cima.
          document.title = title
          win.addEventListener('afterprint', () => setTimeout(cleanup, 0), { once: true })
          win.focus()
          win.print()
          // O Chrome bloqueia em print(); os outros retornam na hora e disparam afterprint depois.
          setTimeout(cleanup, 60_000)
          resolve()
        } catch (e) {
          cleanup()
          reject(e)
        }
      },
      { once: true }
    )
    frame.srcdoc = html
    document.body.appendChild(frame)
  })
}

function imagesLoaded(doc: Document): Promise<unknown> {
  return Promise.all(
    Array.from(doc.images)
      .filter(img => !img.complete)
      .map(
        img =>
          new Promise((r) => {
            img.addEventListener('load', r, { once: true })
            img.addEventListener('error', r, { once: true })
          })
      )
  )
}

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
