// Calls the tools through a real MCP client; only the HTTP API (fetch) is faked.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { buildServer } from '../src/server.js'

const ADO_BOARD = 99
const ADO_COLUMN = 990

interface Call { method: string, path: string, query: Record<string, string>, body?: Record<string, unknown> }

let calls: Call[] = []
let client: Client
const realFetch = globalThis.fetch

const card = (id: number, columnId = 1, boardId = 1) => ({ id, title: `card ${id}`, columnId, boardId, tags: [] })

function respond({ method, path, body }: Call): unknown {
  if (path === '/integrations/azure-devops') return { boardId: ADO_BOARD }
  if (path === `/boards/${ADO_BOARD}/columns`) return [{ id: ADO_COLUMN }]
  if (path === '/search/cards') return { total: 3, offset: 0, limit: 1, cards: [{ ...card(5), columnName: 'TO-DO', category: 'todo' }] }
  if (/^\/cards\/\d+\/dependencies/.test(path)) return { blocked: true, blockedBy: [], blocking: [] }
  if (path === '/cards' && method === 'POST') return card(100, body!.columnId as number)
  const match = /^\/cards\/(\d+)$/.exec(path)
  // card 900 lives on the Azure DevOps board
  if (match) return Number(match[1]) === 900 ? card(900, ADO_COLUMN, ADO_BOARD) : { ...card(Number(match[1])), ...body }
  if (path === '/reports/time') return { totalMs: 1000, groups: [] }
  if (path === '/backup/files') return { name: 'manual-x.zip' }
  return {}
}

/** The API calls a tool made, without the guard's lookups. */
const apiCalls = (method?: string) => calls.filter(c =>
  c.path !== '/integrations/azure-devops' && c.path !== `/boards/${ADO_BOARD}/columns` && (!method || c.method === method))

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name: `clicklocal_${name}`, arguments: args })
  const text = (result.content as { text: string }[])[0]!.text
  return { isError: result.isError === true, text }
}

before(async () => {
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const request = {
      method: init?.method ?? 'GET',
      path: url.pathname.replace(/^\/api/, ''),
      query: Object.fromEntries(url.searchParams),
      body: init?.body ? JSON.parse(String(init.body)) : undefined
    }
    calls.push(request)
    return new Response(JSON.stringify(respond(request)))
  }) as typeof fetch

  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: 'test', version: '1.0.0' })
  await buildServer().connect(serverSide)
  await client.connect(clientSide)
})
beforeEach(() => {
  calls = []
})
after(async () => {
  await client.close()
  globalThis.fetch = realFetch
})

describe('search_cards', () => {
  it('sends the filters, hides the Azure DevOps board and says where to continue', async () => {
    const result = await call('search_cards', { q: 'login', priority: ['high', 'urgent'], blocked: false, limit: 1 })
    assert.deepEqual(apiCalls()[0]!.query, { q: 'login', priority: 'high,urgent', blocked: 'false', excludeBoardIds: '99', limit: '1' })
    const data = JSON.parse(result.text)
    assert.equal(data.nextOffset, 1)
    assert.equal(data.items[0].columnName, 'TO-DO')
  })

  it('refuses the Azure DevOps board', async () => {
    assert.equal((await call('search_cards', { boardId: ADO_BOARD })).isError, true)
    assert.equal(apiCalls().length, 0)
  })
})

describe('batch tools', () => {
  it('creates the allowed cards and reports the refused one', async () => {
    const result = await call('batch_create_cards', { cards: [{ columnId: 1, title: 'ok' }, { columnId: ADO_COLUMN, title: 'no' }] })
    assert.deepEqual(apiCalls('POST').map(c => c.body!.title), ['ok'])
    assert.match(result.text, /Azure DevOps/)
  })

  it('updates the allowed cards and never writes to a protected one', async () => {
    const result = await call('batch_update_cards', { updates: [{ cardId: 1, priority: 'high' }, { cardId: 900, priority: 'low' }] })
    assert.deepEqual(apiCalls('PATCH').map(c => c.path), ['/cards/1'])
    assert.match(result.text, /Azure DevOps/)
  })
})

describe('dependency tools', () => {
  it('lists, adds and removes blockers', async () => {
    await call('list_dependencies', { cardId: 1 })
    await call('add_dependency', { cardId: 1, blockerId: 2 })
    await call('remove_dependency', { cardId: 1, blockerId: 2 })
    const used = apiCalls().filter(c => c.path.includes('/dependencies'))
    assert.deepEqual(used.map(c => `${c.method} ${c.path}`), [
      'GET /cards/1/dependencies',
      'POST /cards/1/dependencies',
      'DELETE /cards/1/dependencies/2'
    ])
    assert.deepEqual(used[1]!.body, { blockerId: 2 })
  })

  it('refuses a protected blocker', async () => {
    assert.equal((await call('add_dependency', { cardId: 1, blockerId: 900 })).isError, true)
    assert.equal(apiCalls('POST').length, 0)
  })
})

describe('time_report and backup_snapshot', () => {
  it('passes the report period and grouping through', async () => {
    const result = await call('time_report', { from: '2026-01-01', to: '2026-01-31', groupBy: 'tag', tagIds: [1, 2] })
    assert.deepEqual(apiCalls()[0]!.query, { from: '2026-01-01', to: '2026-01-31', groupBy: 'tag', tagIds: '1,2' })
    assert.equal(JSON.parse(result.text).totalMs, 1000)
  })

  it('takes a snapshot', async () => {
    const result = await call('backup_snapshot')
    assert.deepEqual(apiCalls().map(c => `${c.method} ${c.path}`), ['POST /backup/files'])
    assert.match(result.text, /manual-x\.zip/)
  })
})
