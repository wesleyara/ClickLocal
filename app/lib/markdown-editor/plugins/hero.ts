import type MarkdownIt from 'markdown-it'

import { PanelTop } from '@lucide/vue'

import { defineToolbarPlugin } from '../utils/toolbar'

/**
 * Hero: um bloco de frontmatter no topo do documento que define o cabeçalho dele.
 *
 *     ---
 *     title: Nome do documento
 *     subtitle: Uma linha sobre ele
 *     author: Fulano
 *     date: 2026-11-24
 *     tags: [api, backend]
 *     status: rascunho
 *     version: 1.0
 *     ---
 *
 * No preview vira uma capa (título, subtítulo, autor · data, tags, status e versão); no PDF, o
 * cabeçalho da primeira página. O texto continua Markdown puro, legível em qualquer editor.
 */
export interface HeroFields {
  author?: string
  date?: string
  status?: string
  subtitle?: string
  tags: string[]
  title?: string
  version?: string
}

export interface ParsedHero {
  /** Markdown sem o bloco do hero. */
  body: string
  /** `null` quando o documento não começa com um hero. */
  hero: HeroFields | null
}

const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

/** Status reconhecidos (com cor própria); qualquer outro valor aparece em cinza. */
export const HERO_STATUSES = ['rascunho', 'revisão', 'final'] as const

const unquote = (v: string) => v.trim().replace(/^(["'])([\s\S]*)\1$/, '$2')

/** Lê o YAML simples do hero: `chave: valor`, listas `[a, b]` ou itens `- a` nas linhas abaixo. */
export function parseHeroFields(yaml: string): HeroFields {
  const fields: HeroFields = { tags: [] }
  let listKey: null | string = null
  for (const line of yaml.split(/\r?\n/)) {
    const item = /^\s+-\s+(.*)$/.exec(line) ?? /^-\s+(.*)$/.exec(line)
    if (item && listKey === 'tags') {
      const tag = unquote(item[1]!)
      if (tag) fields.tags.push(tag)
      continue
    }
    const pair = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line)
    if (!pair) continue
    const key = pair[1]!.toLowerCase()
    const raw = pair[2]!.trim()
    listKey = raw === '' ? key : null
    if (key === 'tags') {
      const list = /^\[(.*)\]$/.exec(raw)
      const parts = list ? list[1]!.split(',') : raw ? raw.split(',') : []
      fields.tags.push(...parts.map(unquote).filter(Boolean))
      continue
    }
    if (['author', 'date', 'status', 'subtitle', 'title', 'version'].includes(key) && raw) {
      fields[key as Exclude<keyof HeroFields, 'tags'>] = unquote(raw)
    }
  }
  return fields
}

/** Separa o hero (frontmatter do topo) do resto do documento. */
export function parseHero(markdown: string): ParsedHero {
  const match = FRONTMATTER.exec(markdown)
  if (!match) return { body: markdown, hero: null }
  return { body: markdown.slice(match[0].length), hero: parseHeroFields(match[1]!) }
}

const today = () => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** O bloco de hero de um documento novo (o título vem do nome do arquivo, sem `.md`). */
export function heroTemplate(fields: Partial<HeroFields> = {}): string {
  const tags = fields.tags?.length ? `[${fields.tags.join(', ')}]` : '[]'
  return [
    '---',
    `title: ${fields.title ?? 'Título do documento'}`,
    `subtitle: ${fields.subtitle ?? 'Uma linha sobre o que este documento define'}`,
    `author: ${fields.author ?? ''}`,
    `date: ${fields.date ?? today()}`,
    `tags: ${tags}`,
    `status: ${fields.status ?? 'rascunho'}`,
    `version: ${fields.version ?? '0.1'}`,
    '---',
    '',
    ''
  ].join('\n')
}

/** Data ISO (`2026-11-24`) por extenso no idioma do documento; outros formatos ficam como estão. */
export function formatHeroDate(value: string, language = 'pt-BR'): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!iso) return value
  const date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(date)
}

export const heroStatusKind = (status: string): string => {
  const s = status.trim().toLowerCase()
  if (['final', 'aprovado', 'publicado', 'done'].includes(s)) return 'final'
  if (['revisão', 'revisao', 'review', 'em revisão'].includes(s)) return 'review'
  if (['rascunho', 'draft'].includes(s)) return 'draft'
  return 'other'
}

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** HTML da capa. Compartilhado entre o preview (classes `mde-hero-*`) e o PDF. */
export function renderHeroHtml(hero: HeroFields, language = 'pt-BR'): string {
  const badges = [
    hero.status
      ? `<span class="mde-hero-status mde-hero-status--${heroStatusKind(hero.status)}">${escape(hero.status)}</span>`
      : '',
    hero.version
      ? `<span class="mde-hero-version">v${escape(hero.version.replace(/^v/i, ''))}</span>`
      : ''
  ].join('')
  const byline = [hero.author, hero.date ? formatHeroDate(hero.date, language) : '']
    .filter(Boolean)
    .map(v => `<span>${escape(v!)}</span>`)
    .join('<span class="mde-hero-dot">·</span>')
  const tags = hero.tags.map(t => `<span class="mde-hero-tag">${escape(t)}</span>`).join('')
  return [
    `<header class="mde-hero">`,
    badges ? `<div class="mde-hero-badges">${badges}</div>` : '',
    hero.title ? `<h1 class="mde-hero-title">${escape(hero.title)}</h1>` : '',
    hero.subtitle ? `<p class="mde-hero-subtitle">${escape(hero.subtitle)}</p>` : '',
    byline ? `<p class="mde-hero-byline">${byline}</p>` : '',
    tags ? `<div class="mde-hero-tags">${tags}</div>` : '',
    `</header>\n`
  ].join('')
}

/** Regra do markdown-it: um frontmatter na primeira linha vira a capa no preview (em vez de virar
 * uma linha horizontal + título setext). Registrada globalmente em `utils/setup.ts`. */
export function heroMarkdownIt(md: MarkdownIt, getLanguage: () => string = () => 'pt-BR') {
  md.block.ruler.before(
    'hr',
    'mde_hero',
    (state, startLine, endLine, silent) => {
      if (startLine !== 0 || state.blkIndent !== 0) return false
      const lineText = (n: number) =>
        state.src.slice(state.bMarks[n]! + state.tShift[n]!, state.eMarks[n])
      if (lineText(startLine).trim() !== '---') return false
      let end = startLine + 1
      while (end < endLine && lineText(end).trim() !== '---') end++
      if (end >= endLine) return false
      if (silent) return true
      const yaml = state.src.slice(state.bMarks[startLine + 1], state.bMarks[end])
      const token = state.push('mde_hero', 'header', 0)
      token.block = true
      token.content = yaml
      token.map = [startLine, end + 1]
      state.line = end + 1
      return true
    },
    { alt: [] }
  )
  md.renderer.rules.mde_hero = (tokens, idx) =>
    renderHeroHtml(parseHeroFields(tokens[idx]!.content), getLanguage())
}

/** Botão "Hero" da toolbar: cria o bloco no topo, ou leva o cursor até ele se já existir. */
export function heroPlugin(options: { defaults?: () => Partial<HeroFields> } = {}) {
  return defineToolbarPlugin({
    name: 'hero',
    buttons: [
      {
        key: 'hero',
        // Logo antes do menu "Inserir".
        group: 'insert',
        title: 'Hero (capa do documento)',
        icon: PanelTop,
        onClick: ({ focus, getValue, setValue }) => {
          const value = getValue()
          if (!parseHero(value).hero)
            setValue(heroTemplate(options.defaults?.()) + value.trimStart())
          focus()
        }
      }
    ]
  })
}
