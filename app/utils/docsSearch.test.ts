import { describe, expect, it } from 'vitest'
import { searchDocs, sectionsFromPage, slugify } from './docsSearch'

const source = `<script setup lang="ts">
const secret = 'invisível'
</script>
<template>
  <div>
    <h1>Backup</h1>
    <h2 id="lixeira">
      Lixeira
    </h2>
    <p :class="a > b ? 'x' : 'y'">Itens excluídos ficam <strong>30 dias</strong>.</p>
    <h2>Restauração</h2>
    <p>Envie o zip.</p>
  </div>
</template>`

const sections = sectionsFromPage(source, '/docs/backup', 'Backup')

describe('docs search', () => {
  it('splits a page by h2, without script or markup', () => {
    expect(sections.map(s => s.to)).toEqual(['/docs/backup', '/docs/backup#lixeira', '/docs/backup#restauracao'])
    expect(sections[1]!.text).toBe('Itens excluídos ficam 30 dias .')
    expect(JSON.stringify(sections)).not.toContain('invisível')
  })

  it('ignores accents and requires every word', () => {
    expect(searchDocs(sections, 'excluidos dias').map(s => s.heading)).toEqual(['Lixeira'])
    expect(searchDocs(sections, 'excluidos zip')).toEqual([])
    expect(searchDocs(sections, '   ')).toEqual([])
  })

  it('slugifies headings', () => {
    expect(slugify('Você e agentes')).toBe('voce-e-agentes')
  })
})
