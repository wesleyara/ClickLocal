// Gera app/utils/mcpTools.generated.json (a página /docs/mcp-tools) a partir das tools que o servidor registra.
// `npm run docs` grava; `npm run docs:check` falha se o arquivo estiver desatualizado (usado no CI).
import { readFileSync, writeFileSync } from 'node:fs'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { buildServer } from '../src/server.js'

const OUTPUT = new URL('../../app/utils/mcpTools.generated.json', import.meta.url)

// A primeira regra que casar com o nome da tool define o grupo.
const RULES: [string, RegExp][] = [
  ['Lixeira', /trash/],
  ['Templates de board', /board_template/],
  ['Dependências', /dependenc/],
  ['Horas', /timer|time_/],
  ['Backup', /backup/],
  ['Comentários', /comment/],
  ['Subtarefas', /subtask/],
  ['Tags em cards', /(attach|detach)_tag/],
  ['Colunas', /column/],
  ['Boards', /_boards?($|_)|archived/],
  ['Cards', /card|next_task/]
]
const ORDER = ['Boards', 'Colunas', 'Templates de board', 'Cards', 'Dependências', 'Tags em cards', 'Subtarefas', 'Comentários', 'Horas', 'Lixeira', 'Backup']

const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
const client = new Client({ name: 'gen-docs', version: '1.0.0' })
await buildServer().connect(serverSide)
await client.connect(clientSide)
const { tools } = await client.listTools()
await client.close()

const groups = ORDER.map(title => ({ title, tools: [] as { name: string, params: string, description: string }[] }))
for (const tool of tools) {
  const title = RULES.find(([, pattern]) => pattern.test(tool.name))?.[0]
  const group = groups.find(g => g.title === title)
  if (!group) throw new Error(`Tool sem grupo: ${tool.name}. Ajuste RULES em mcp-server/scripts/gen-docs.ts.`)
  const required = new Set(tool.inputSchema.required ?? [])
  const params = Object.keys(tool.inputSchema.properties ?? {}).map(p => required.has(p) ? p : `${p}?`)
  group.tools.push({ name: tool.name, params: params.join(', ') || 'nenhum', description: tool.description ?? '' })
}

const json = `${JSON.stringify(groups.filter(g => g.tools.length), null, 2)}\n`
if (process.argv.includes('--check')) {
  let current = ''
  try {
    current = readFileSync(OUTPUT, 'utf8')
  } catch { /* arquivo ausente conta como desatualizado */ }
  if (current !== json) {
    console.error('Referência MCP desatualizada. Rode `npm run docs` em mcp-server/ e faça commit.')
    process.exit(1)
  }
} else {
  writeFileSync(OUTPUT, json)
  console.log(`${tools.length} tools em ${OUTPUT.pathname}`)
}
