import { describe, expect, it } from 'vitest'
import { CARD_REFERENCE, categoryRank, inferColumnCategory, priorityRank } from './workflow'

describe('inferColumnCategory', () => {
  it.each([
    ['TO-DO', 'todo'],
    ['Bugs', 'todo'],
    ['Backlog', 'todo'],
    ['Doing', 'doing'],
    ['In-progress', 'doing'],
    ['Em andamento', 'doing'],
    ['Testing', 'doing'],
    ['Revisão', 'doing'],
    ['Done', 'done'],
    ['Feito', 'done'],
    ['Concluído', 'done']
  ])('%s → %s', (name, expected) => {
    expect(inferColumnCategory(name)).toBe(expected)
  })

  it('prefers the Azure DevOps mapping over the name', () => {
    expect(inferColumnCategory('Fila', 'Completed')).toBe('done')
    expect(inferColumnCategory('Done', 'Proposed')).toBe('todo')
    expect(inferColumnCategory('Fila', 'Resolved')).toBe('doing')
  })
})

describe('ranks', () => {
  it('orders categories todo < doing < done', () => {
    expect(categoryRank('todo')).toBeLessThan(categoryRank('doing'))
    expect(categoryRank('doing')).toBeLessThan(categoryRank('done'))
  })

  it('puts no priority below low and urgent on top', () => {
    expect(priorityRank(null)).toBe(0)
    expect(priorityRank('low')).toBeLessThan(priorityRank('urgent'))
  })
})

describe('CARD_REFERENCE', () => {
  const refs = (text: string) => [...text.matchAll(CARD_REFERENCE)].map(m => Number(m[2]))

  it('finds #id references', () => {
    expect(refs('veja #12 e (#345), depois #6.')).toEqual([12, 345, 6])
  })

  it('ignores headings, entities, anchors and words', () => {
    expect(refs('# Título')).toEqual([])
    expect(refs('&#123; a#12 /page#3 ##4')).toEqual([])
  })
})
