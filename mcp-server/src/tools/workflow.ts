import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { jsonResult } from '../format.js'
import { apiFetch } from '../http-client.js'
import { toToolError } from '../errors.js'
import { assertBoardAllowed, assertCardAllowed, getAdoProtectedBoardId } from '../guards/ado-guard.js'
import { shapeCard, type ApiCard } from '../shape.js'
import { shapeInputs } from './cards.js'

function query(params: Record<string, string | number | boolean | string[] | number[] | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      if (value.length) search.set(key, value.join(','))
    } else {
      search.set(key, String(value))
    }
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

export function registerWorkflowTools(server: McpServer) {
  server.registerTool(
    'clicklocal_search_cards',
    {
      title: 'Buscar cards',
      description: 'Busca cards em todos os boards (ou num só): texto no título, descrição e comentários ("#12" ou "12" acha pelo ID), tags, coluna, categoria da coluna (todo/doing/done), prioridade, prazo e bloqueio. Resposta resumida e paginada.',
      inputSchema: {
        q: z.string().optional().describe('Texto livre'),
        boardId: z.number().int().positive().optional(),
        columnId: z.number().int().positive().optional(),
        category: z.enum(['todo', 'doing', 'done']).optional().describe('Etapa da coluna'),
        priority: z.array(z.enum(['low', 'medium', 'high', 'urgent'])).optional().describe('Qualquer uma destas prioridades'),
        tagIds: z.array(z.number().int().positive()).optional().describe('Tem ao menos uma destas tags'),
        tags: z.array(z.string()).optional().describe('Tem ao menos uma tag com um destes nomes'),
        blocked: z.boolean().optional().describe('true: só bloqueados; false: só desbloqueados'),
        due: z.enum(['overdue', 'today', 'week', 'none', 'any']).optional().describe('overdue: vencido e não feito; week: vence nos próximos 7 dias; none: sem prazo'),
        parentId: z.number().int().positive().optional().describe('Só filhos deste card'),
        includeArchived: z.boolean().optional(),
        sort: z.enum(['updated', 'priority', 'due']).optional().describe('Ordem (padrão: atualizados recentemente)'),
        ...shapeInputs
      }
    },
    async ({ mode, fields, limit, offset, boardId, ...filters }) => {
      try {
        if (boardId !== undefined) await assertBoardAllowed(boardId)
        const protectedBoardId = await getAdoProtectedBoardId()
        const result = await apiFetch<{ total: number, offset: number, limit: number, cards: ApiCard[] }>(`/search/cards${query({
          ...filters,
          boardId,
          excludeBoardIds: protectedBoardId ? [protectedBoardId] : undefined,
          limit: limit ?? 50,
          offset
        })}`)
        const end = result.offset + result.cards.length
        return jsonResult({
          total: result.total,
          offset: result.offset,
          ...(end < result.total ? { nextOffset: end } : {}),
          // search results come from every board, so keep where each one lives
          items: result.cards.map(card => fields?.length || mode === 'full'
            ? shapeCard(card, mode, fields)
            : { ...shapeCard(card), boardId: card.boardId, columnName: card.columnName, category: card.category })
        })
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_list_dependencies',
    {
      title: 'Listar dependências do card',
      description: 'Mostra por quais cards este está bloqueado (blockedBy, com open=true se ainda bloqueia) e quais ele bloqueia (blocking). blocked=true quando há bloqueador aberto (fora de coluna "done" e não arquivado).',
      inputSchema: {
        cardId: z.number().int().positive().describe('ID do card')
      }
    },
    async ({ cardId }) => {
      try {
        await assertCardAllowed(cardId)
        return jsonResult(await apiFetch(`/cards/${cardId}/dependencies`))
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_add_dependency',
    {
      title: 'Adicionar bloqueador',
      description: 'Registra que cardId está bloqueado por blockerId. Recusa ciclos. Bloqueio só avisa: mover um card bloqueado continua permitido.',
      inputSchema: {
        cardId: z.number().int().positive().describe('Card que fica bloqueado'),
        blockerId: z.number().int().positive().describe('Card que bloqueia')
      }
    },
    async ({ cardId, blockerId }) => {
      try {
        await Promise.all([assertCardAllowed(cardId), assertCardAllowed(blockerId)])
        return jsonResult(await apiFetch(`/cards/${cardId}/dependencies`, { method: 'POST', body: JSON.stringify({ blockerId }) }))
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_remove_dependency',
    {
      title: 'Remover bloqueador',
      description: 'Remove o vínculo "cardId está bloqueado por blockerId".',
      inputSchema: {
        cardId: z.number().int().positive(),
        blockerId: z.number().int().positive()
      }
    },
    async ({ cardId, blockerId }) => {
      try {
        await assertCardAllowed(cardId)
        return jsonResult(await apiFetch(`/cards/${cardId}/dependencies/${blockerId}`, { method: 'DELETE' }))
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_next_task',
    {
      title: 'Próxima task desbloqueada',
      description: 'Sugere as próximas tasks de um board: cards em colunas "todo", não arquivados e sem bloqueador aberto, por prioridade, depois prazo, depois ordem no board. Também diz quantas estão disponíveis e quantas bloqueadas.',
      inputSchema: {
        boardId: z.number().int().positive(),
        limit: z.number().int().min(1).max(20).optional().describe('Quantas sugerir (padrão 1)')
      }
    },
    async ({ boardId, limit }) => {
      try {
        await assertBoardAllowed(boardId)
        return jsonResult(await apiFetch(`/boards/${boardId}/next-task${query({ limit })}`))
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_time_report',
    {
      title: 'Relatório de horas',
      description: 'Horas registradas num período, agrupadas por dia, board, tag ou card (mesmo relatório da tela Relatórios). Datas no formato YYYY-MM-DD (dias locais, inclusivos).',
      inputSchema: {
        from: z.string().optional().describe('Início (YYYY-MM-DD)'),
        to: z.string().optional().describe('Fim (YYYY-MM-DD)'),
        groupBy: z.enum(['day', 'board', 'tag', 'card']).optional().describe('Padrão: day'),
        boardId: z.number().int().positive().optional(),
        tagIds: z.array(z.number().int().positive()).optional()
      }
    },
    async ({ boardId, ...params }) => {
      try {
        if (boardId !== undefined) await assertBoardAllowed(boardId)
        return jsonResult(await apiFetch(`/reports/time${query({ ...params, boardId })}`))
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_backup_snapshot',
    {
      title: 'Snapshot de backup',
      description: 'Salva agora um backup completo do ClickLocal (banco + anexos) em data/backups (ficam os 10 mais recentes). Use antes de mudanças grandes ou arriscadas em lote.',
      inputSchema: {}
    },
    async () => {
      try {
        return jsonResult(await apiFetch('/backup/files', { method: 'POST' }))
      } catch (err) {
        return toToolError(err)
      }
    }
  )
}
