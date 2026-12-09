export interface DocsSection {
  to: string
  page: string
  heading: string
  text: string
}

/** Lowercase and without accents, so "relatorio" finds "Relatório". */
export function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

export function slugify(value: string): string {
  return normalizeText(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

function plainText(markup: string): string {
  return markup
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\{\{[\s\S]*?\}\}/g, ' ')
    // tags, including the ones whose attribute values contain ">"
    .replace(/<\/?[A-Za-z](?:"[^"]*"|'[^']*'|[^'">])*>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Splits the source of a docs page (.vue) into one searchable section per `<h2>`. */
export function sectionsFromPage(source: string, to: string, page: string): DocsSection[] {
  const template = source.slice(source.indexOf('<template>'))
  const [intro = '', ...parts] = template.split(/<h2[^>]*>/)
  const sections = [{ to, page, heading: '', text: plainText(intro) }]
  for (const part of parts) {
    const [title = '', body = ''] = part.split('</h2>')
    const heading = plainText(title)
    // headings built from data have no static anchor
    sections.push({ to: heading ? `${to}#${slugify(heading)}` : to, page, heading, text: plainText(body) })
  }
  return sections
}

/** Sections containing every word of the query; matches in titles come first. */
export function searchDocs(sections: DocsSection[], query: string, limit = 8): (DocsSection & { snippet: string })[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return sections
    .flatMap((section) => {
      const title = normalizeText(`${section.page} ${section.heading}`)
      const body = normalizeText(section.text)
      if (!words.every(w => title.includes(w) || body.includes(w))) return []
      const score = words.filter(w => title.includes(w)).length
      const at = Math.max(0, body.indexOf(words.find(w => body.includes(w)) ?? '') - 40)
      const snippet = `${at ? '…' : ''}${section.text.slice(at, at + 120)}${section.text.length > at + 120 ? '…' : ''}`
      return [{ ...section, snippet, score }]
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}
