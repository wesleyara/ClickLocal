import type { TokenizerAndRendererExtension, Tokens } from 'marked'

import { Marked } from 'marked'

/**
 * Partes puras da exportação para PDF (`plugins/export-pdf.ts`): o Markdown como HTML e o documento
 * imprimível em volta dele. O navegador imprime esse documento a partir de um iframe isolado
 * ("Salvar como PDF"), então o texto continua selecionável e o layout vem do CSS de impressão.
 */

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Colore o código de uma linguagem, ou `null` quando ela é desconhecida (o código sai escapado). */
export type Highlighter = (code: string, lang: string) => null | string

/** Renderiza uma fórmula KaTeX; `null` quando falha (a fonte sai como código). */
export type MathRenderer = (tex: string, displayMode: boolean) => null | string

export interface PdfBody {
  /** Fonte de cada bloco mermaid, em ordem. */
  diagrams: string[]
  /** HTML com `<!--diagram:N-->` onde vai cada bloco mermaid. */
  html: string
}

const diagramMark = (i: number) => `<!--diagram:${i}-->`

const ADMONITION_TYPES = new Set(['caution', 'danger', 'error', 'note', 'tip', 'warning'])

/** Markdown (GFM: tabelas, listas de tarefa, tachado) para HTML. Também entende os blocos que o
 * editor renderiza além do GFM: `$$ … $$` / `$ … $` (KaTeX) e `!!! tipo Título … !!!`
 * (admonitions). Blocos mermaid viram marcadores, preenchidos depois por `fillDiagrams`. */
export function renderPdfBody(
  markdown: string,
  options: { highlight?: Highlighter, math?: MathRenderer } = {}
): PdfBody {
  const { highlight, math } = options
  const diagrams: string[] = []

  const mathHtml = (tex: string, display: boolean) =>
    math?.(tex, display)
    ?? (display
      ? `<pre class="math-source"><code>${escapeHtml(tex)}</code></pre>`
      : `<code>${escapeHtml(tex)}</code>`)

  const blockMath: TokenizerAndRendererExtension = {
    name: 'blockMath',
    level: 'block',
    start: src => src.match(/^\$\$/m)?.index,
    tokenizer(src) {
      const match = /^\$\$[ \t]*\n?([\s\S]+?)\n?[ \t]*\$\$[ \t]*(?:\n|$)/.exec(src)
      if (match) return { type: 'blockMath', raw: match[0], text: match[1]!.trim() }
      return undefined
    },
    renderer: token => `<div class="math">${mathHtml(token.text as string, true)}</div>\n`
  }

  const inlineMath: TokenizerAndRendererExtension = {
    name: 'inlineMath',
    level: 'inline',
    start: src => src.indexOf('$'),
    tokenizer(src) {
      const match = /^\$(?!\s)((?:\\.|[^\\$\n])+?)(?<!\s)\$(?!\d)/.exec(src)
      if (match) return { type: 'inlineMath', raw: match[0], text: match[1]! }
      return undefined
    },
    renderer: token => mathHtml(token.text as string, false)
  }

  const admonition: TokenizerAndRendererExtension = {
    name: 'admonition',
    level: 'block',
    start: src => src.match(/^!!! /m)?.index,
    tokenizer(src) {
      const match = /^!!! *(\w+)(?: +([^\n]*))?\n([\s\S]*?)\n?!!![ \t]*(?:\n|$)/.exec(src)
      if (!match) return undefined
      const kind = match[1]!.toLowerCase()
      const token = {
        type: 'admonition',
        raw: match[0],
        kind: ADMONITION_TYPES.has(kind) ? kind : 'note',
        title: match[2]?.trim() ?? '',
        tokens: [] as Tokens.Generic[]
      }
      this.lexer.blockTokens(match[3] ?? '', token.tokens)
      return token
    },
    renderer(token) {
      const title = token.title
        ? `<p class="admonition-title">${escapeHtml(token.title as string)}</p>`
        : ''
      const body = this.parser.parse(token.tokens ?? [])
      return `<aside class="admonition admonition-${token.kind as string}">${title}${body}</aside>\n`
    }
  }

  const marked = new Marked({
    gfm: true,
    extensions: [blockMath, inlineMath, admonition],
    renderer: {
      code({ lang, text }: Tokens.Code) {
        const language = (lang ?? '').trim().split(/\s/)[0]?.toLowerCase() ?? ''
        if (language === 'mermaid') {
          diagrams.push(text)
          return `<figure class="diagram">${diagramMark(diagrams.length - 1)}</figure>\n`
        }
        const code = (language && highlight?.(text, language)) || escapeHtml(text)
        const label = language ? `<span class="code-lang">${escapeHtml(language)}</span>` : ''
        return `<div class="code">${label}<pre><code class="hljs">${code}</code></pre></div>\n`
      },
      image({ href, text, title }: Tokens.Image) {
        const src = escapeHtml(href ?? '')
        // Mesmo atalho do editor: `![video](url)` é um vídeo; no papel vira um link.
        if (text.trim().toLowerCase() === 'video') return `<a href="${src}">${src}</a>`
        const t = title ? ` title="${escapeHtml(title)}"` : ''
        return `<img src="${src}" alt="${escapeHtml(text)}"${t}>`
      },
      table(token: Tokens.Table) {
        const cell = (c: Tokens.TableCell, tag: 'td' | 'th') =>
          `<${tag}${c.align ? ` style="text-align:${c.align}"` : ''}>${this.parser.parseInline(c.tokens)}</${tag}>`
        const head = `<tr>${token.header.map(c => cell(c, 'th')).join('')}</tr>`
        const body = token.rows.map(r => `<tr>${r.map(c => cell(c, 'td')).join('')}</tr>`).join('')
        return `<div class="table"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>\n`
      }
    }
  })

  return { html: marked.parse(markdown, { async: false }) as string, diagrams }
}

/** Põe os diagramas desenhados (SVG, ou `null` quando falhou) no lugar dos marcadores. */
export function fillDiagrams(body: PdfBody, svgs: (null | string)[]): string {
  return body.html.replace(/<!--diagram:(\d+)-->/g, (_, i: string) => {
    const svg = svgs[Number(i)]
    return (
      svg
      ?? `<pre class="diagram-source"><code>${escapeHtml(body.diagrams[Number(i)] ?? '')}</code></pre>`
    )
  })
}

export interface PdfDocument {
  /** HTML do corpo (depois de `fillDiagrams`). */
  bodyHtml: string
  /** Regras `@font-face` copiadas do app, para as fontes dele saírem no PDF. */
  fontFaces?: string
  /** Capa do documento: o hero (`renderHeroHtml`). Sem hero, o PDF começa direto no conteúdo. */
  heroHtml?: string
  /** Idioma do documento (`en`, `pt-BR`). */
  lang: string
  /** Nome do documento: título do PDF e texto do rodapé de cada página. */
  title?: string
}

/** Nome do arquivo do PDF (o diálogo de impressão o tira do título do documento). */
export function pdfFileName(...parts: (string | undefined)[]): string {
  return parts
    .map(p =>
      (p ?? '')
        .trim()
        .replace(/[\\/:*?"<>|]+/g, '-')
        .replace(/\s+/g, ' ')
    )
    .filter(Boolean)
    .join(' - ')
}

/** O documento HTML imprimível. As cores são a paleta de impressão, independentes do tema do app. */
export function pdfDocument(doc: PdfDocument): string {
  const cover = doc.heroHtml ? `<div class="cover">\n${doc.heroHtml}</div>` : ''
  return `<!doctype html>
<html lang="${escapeHtml(doc.lang)}">
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="${FONTS_URL}">
<title>${escapeHtml(pdfFileName(doc.title) || 'document')}</title>
<style>${doc.fontFaces ?? ''}
${pageFooterCss(doc.title ?? '')}
${PRINT_CSS}</style>
</head>
<body>
<table class="sheet">
<thead><tr><td><div class="sheet-top"></div></td></tr></thead>
<tbody><tr><td class="sheet-body">
${cover}
<main class="note">
${doc.bodyHtml}
</main>
</td></tr></tbody>
<tfoot><tr><td><div class="sheet-bottom"></div></td></tr></tfoot>
</table>
</body>
</html>`
}

/** Rodapé próprio de cada página: título do documento à esquerda, "página / total" à direita. */
function pageFooterCss(title: string): string {
  // String CSS entre aspas; "<" escapado para o título não fechar a tag <style>.
  const text = JSON.stringify(title.replace(/[\r\n]+/g, ' ').slice(0, 120)).replace(/</g, '\\3C ')
  return `@page {
  size: A4;
  margin: 0 0 14mm;
  @bottom-left {
    content: ${text};
    margin-left: 18mm;
    font: 7.5pt 'JetBrains Mono', ui-monospace, monospace;
    color: #a1a1aa;
    vertical-align: top;
    padding-top: 3mm;
  }
  @bottom-right {
    content: counter(page) " / " counter(pages);
    margin-right: 18mm;
    font: 7.5pt 'JetBrains Mono', ui-monospace, monospace;
    color: #a1a1aa;
    vertical-align: top;
    padding-top: 3mm;
  }
}`
}

/** Mesmas fontes do preview (o iframe de impressão não herda as folhas do app). */
const FONTS_URL
  = 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,100..800;1,100..800&amp;family=Source+Serif+4:ital,opsz,wght@0,8..60,200..900;1,8..60,200..900&amp;display=swap'

const PRINT_CSS = `
:root {
  --ink: #18181b;
  --ink-muted: #52525b;
  --ink-subtle: #71717a;
  --rule: #e4e4e7;
  --paper-tint: #f7f7f8;
  --accent: #3b5bdb;
  --accent-soft: #edf1fd;
  --code-keyword: #7c3aed;
  --code-string: #15803d;
  --code-number: #c2410c;
  --code-comment: #8a8a94;
  --code-title: #1d4ed8;
  --code-type: #b45309;
  --code-meta: #be185d;
  --sans: 'Anthropic Serif', 'Source Serif 4', Georgia, 'Times New Roman', serif;
  --mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
/* A página só tem margem embaixo, ocupada pelo nosso rodapé (\`pageFooterCss\`): sem margem em cima
 * e com um margin box próprio embaixo, o navegador não imprime o cabeçalho/rodapé dele (data, hora,
 * título, URL). O respiro do topo de cada página vem do thead da tabela .sheet, que se repete em
 * toda página impressa. */
table.sheet { width: 100%; border: 0; border-collapse: collapse; border-spacing: 0; }
table.sheet > * > tr > td { padding: 0; border: 0; background: none; vertical-align: top; }
table.sheet > tbody > tr > td.sheet-body { padding: 0 18mm; }
table.sheet > thead > tr, table.sheet > tfoot > tr, table.sheet > tbody > tr { break-inside: auto; }
.sheet-top { height: 18mm; }
.sheet-bottom { height: 4mm; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body {
  margin: 0;
  color: var(--ink);
  background: #fff;
  font-family: var(--sans);
  font-size: 10.5pt;
  line-height: 1.6;
  font-feature-settings: 'cv11', 'ss01';
  -webkit-font-smoothing: antialiased;
  orphans: 3;
  widows: 3;
}

.cover { margin-bottom: 9mm; padding-bottom: 5mm; border-bottom: 1.5pt solid var(--ink); }

.cover .mde-hero { margin: 0; }
.mde-hero-badges { display: flex; flex-wrap: wrap; gap: 1.5mm; margin-bottom: 4mm; }
.mde-hero-status, .mde-hero-version, .mde-hero-tag {
  display: inline-block;
  padding: 0.8mm 2.6mm;
  border-radius: 10mm;
  font-family: var(--mono);
  font-size: 7.5pt;
  font-weight: 500;
  line-height: 1.4;
  white-space: nowrap;
}
.mde-hero-status { text-transform: uppercase; letter-spacing: 0.06em; font-size: 6.8pt; font-weight: 600; }
.mde-hero-status--draft, .mde-hero-status--other { background: #f4f4f5; color: #52525b; }
.mde-hero-status--review { background: #fef3c7; color: #a16207; }
.mde-hero-status--final { background: #dcfce7; color: #1a8042; }
.mde-hero-version { border: 0.5pt solid var(--rule); color: var(--ink-subtle); }
.mde-hero-title { margin: 0; font-size: 26pt; line-height: 1.12; font-weight: 700; letter-spacing: -0.025em; overflow-wrap: anywhere; }
.mde-hero-subtitle { margin: 2.5mm 0 0; color: var(--ink-muted); font-size: 13pt; line-height: 1.4; text-align: left; hyphens: manual; }
.mde-hero-byline { margin: 4mm 0 0; color: var(--ink-subtle); font-family: var(--mono); font-size: 8.5pt; text-align: left; }
.mde-hero-dot { margin: 0 0.6em; }
.mde-hero-tags { display: flex; flex-wrap: wrap; gap: 1.5mm; margin-top: 3mm; }
.mde-hero-tag { background: #f4f4f5; color: var(--ink-muted); }
.mde-hero-tag::before { content: '#'; opacity: 0.5; }

.note > :first-child { margin-top: 0; }
h1, h2, h3, h4, h5, h6 { line-height: 1.3; letter-spacing: -0.01em; break-after: avoid; page-break-after: avoid; }
h1 { margin: 9mm 0 3mm; font-size: 17pt; font-weight: 700; }
h2 { margin: 8mm 0 3mm; padding-bottom: 1.5mm; font-size: 13.5pt; font-weight: 650; border-bottom: 0.75pt solid var(--rule); }
h3 { margin: 6mm 0 2mm; font-size: 11.5pt; font-weight: 650; }
h4, h5, h6 { margin: 5mm 0 1.5mm; font-size: 10.5pt; font-weight: 650; }
h5, h6 { color: var(--ink-muted); }
p { margin: 0 0 3mm; }
p, li, blockquote { text-align: justify; hyphens: auto; }
a { color: var(--accent); text-decoration: none; border-bottom: 0.5pt solid currentColor; }
strong { font-weight: 650; }
mark { background: #fff3bf; color: inherit; padding: 0 0.15em; }
hr { margin: 7mm 0; border: 0; border-top: 0.75pt solid var(--rule); }
img { max-width: 100%; height: auto; border-radius: 1.5mm; break-inside: avoid; }
details { margin: 0 0 3mm; }
summary { font-weight: 650; margin-bottom: 1.5mm; }

ul, ol { margin: 0 0 3mm; padding-left: 6mm; }
li { margin: 0.8mm 0; }
li > p { margin: 0; }
li::marker { color: var(--ink-subtle); }
li:has(> input[type='checkbox']) { list-style: none; margin-left: -5mm; }
input[type='checkbox'] {
  appearance: none;
  display: inline-block;
  width: 3.2mm;
  height: 3.2mm;
  margin: 0 2mm 0 0;
  vertical-align: -0.4mm;
  border: 0.75pt solid var(--ink-subtle);
  border-radius: 0.8mm;
}
input[type='checkbox']:checked {
  background: var(--accent) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4 8.5l2.5 2.5L12 5.5' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center / 100% no-repeat;
  border-color: var(--accent);
}

blockquote {
  margin: 4mm 0;
  padding: 2.5mm 4mm;
  color: var(--ink-muted);
  background: var(--accent-soft);
  border-left: 1mm solid var(--accent);
  border-radius: 0 1.5mm 1.5mm 0;
}
blockquote > :last-child { margin-bottom: 0; }

.admonition {
  --adm: #3b82f6;
  margin: 4mm 0;
  padding: 2.5mm 4mm;
  border: 0.5pt solid color-mix(in srgb, var(--adm) 35%, transparent);
  border-left: 1mm solid var(--adm);
  border-radius: 0 1.5mm 1.5mm 0;
  background: color-mix(in srgb, var(--adm) 7%, #fff);
}
.admonition-tip { --adm: #16a34a; }
.admonition-warning, .admonition-caution { --adm: #d97706; }
.admonition-danger, .admonition-error { --adm: #dc2626; }
.admonition-title { margin: 0 0 1.5mm; color: var(--adm); font-weight: 650; }
.admonition > :last-child { margin-bottom: 0; }

code { font-family: var(--mono); font-size: 0.86em; }
:not(pre) > code {
  padding: 0.25mm 1.2mm;
  color: #1a8042;
  background: #f4f4f5;
  border-radius: 1mm;
}
kbd {
  display: inline-block;
  padding: 0 1.2mm;
  font-family: var(--mono);
  font-size: 0.8em;
  line-height: 1.5;
  background: #fff;
  border: 0.5pt solid var(--ink-subtle);
  border-bottom-width: 1.2pt;
  border-radius: 1mm;
}
/* Tabelas, código, citações e callouts seguem o fluxo e quebram entre páginas (só as linhas de
 * tabela, imagens, fórmulas e diagramas ficam inteiros), para não deixar a página quase vazia. */
.code { position: relative; margin: 4mm 0; }
.code pre, .diagram-source, .math-source {
  margin: 0;
  padding: 3.5mm 4mm;
  background: var(--paper-tint);
  border: 0.5pt solid var(--rule);
  border-radius: 1.5mm;
  font-size: 8.5pt;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.code-lang {
  position: absolute;
  top: 1.5mm;
  right: 2.5mm;
  color: var(--ink-subtle);
  font-family: var(--mono);
  font-size: 6.5pt;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.hljs-keyword, .hljs-selector-tag, .hljs-built_in, .hljs-literal { color: var(--code-keyword); }
.hljs-string, .hljs-regexp, .hljs-addition, .hljs-attribute { color: var(--code-string); }
.hljs-number, .hljs-symbol, .hljs-bullet { color: var(--code-number); }
.hljs-comment, .hljs-quote { color: var(--code-comment); font-style: italic; }
.hljs-title, .hljs-section, .hljs-function { color: var(--code-title); }
.hljs-type, .hljs-class, .hljs-variable, .hljs-template-variable, .hljs-attr, .hljs-property { color: var(--code-type); }
.hljs-meta, .hljs-tag, .hljs-name, .hljs-deletion { color: var(--code-meta); }

.math { margin: 4mm 0; text-align: center; break-inside: avoid; }
math { font-size: 1.1em; }

.table { margin: 4mm 0; }
.note table {
  width: 100%;
  border: 0.75pt solid #ebebeb;
  border-collapse: separate;
  border-spacing: 0;
  border-radius: 2.5mm;
  color: #181818;
  font-size: 9pt;
}
.note th, .note td { padding: 2mm 4mm; text-align: left; vertical-align: top; }
.note th { font-weight: 650; background: #f3f3f3; border-bottom: 0.75pt solid #e0e0e0; }
.note tbody tr + tr td { border-top: 0.75pt solid #ebebeb; }
.note tr { break-inside: avoid; }

.diagram { margin: 5mm 0; text-align: center; break-inside: avoid; }
.diagram svg { max-width: 100%; height: auto; }
/* Os rótulos do mermaid ficam com o visual dele: nada do justificado/hifenização do texto. */
.diagram :is(p, li, span, div) { text-align: inherit; hyphens: manual; letter-spacing: normal; }
`
