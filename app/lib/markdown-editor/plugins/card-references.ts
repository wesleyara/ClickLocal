import type MarkdownIt from 'markdown-it'

import { CARD_REFERENCE } from '#shared/utils/workflow'

/**
 * `#123` no texto (descrição e comentários) vira um link para o card 123 (`/cards/123`, que redireciona
 * para o board dele com o card aberto). Código inline, blocos de código e links existentes ficam como
 * estão, porque só tokens de texto fora de links são tocados.
 */
export function cardReferencesMarkdownIt(md: MarkdownIt, href = (id: number) => `/cards/${id}`) {
  md.core.ruler.after('inline', 'card-references', (state) => {
    for (const block of state.tokens) {
      if (block.type !== 'inline' || !block.children) continue

      let insideLink = 0
      const children: typeof block.children = []
      for (const token of block.children) {
        if (token.type === 'link_open') insideLink++
        if (token.type === 'link_close') insideLink--
        if (token.type !== 'text' || insideLink > 0 || !token.content.includes('#')) {
          children.push(token)
          continue
        }

        let last = 0
        for (const match of token.content.matchAll(CARD_REFERENCE)) {
          const start = match.index + match[1]!.length
          if (start > last) {
            const text = new state.Token('text', '', 0)
            text.content = token.content.slice(last, start)
            children.push(text)
          }
          const id = Number(match[2])
          const open = new state.Token('link_open', 'a', 1)
          open.attrSet('href', href(id))
          open.attrSet('class', 'card-ref')
          const label = new state.Token('text', '', 0)
          label.content = `#${id}`
          children.push(open, label, new state.Token('link_close', 'a', -1))
          last = start + 1 + match[2]!.length
        }
        if (last === 0) {
          children.push(token)
        } else if (last < token.content.length) {
          const rest = new state.Token('text', '', 0)
          rest.content = token.content.slice(last)
          children.push(rest)
        }
      }
      block.children = children
    }
  })
}
