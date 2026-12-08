import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { jsonResult, textResult, toJson } from '../format.js'
import { apiFetch } from '../http-client.js'
import { toToolError } from '../errors.js'
import { assertBoardAllowed, assertCardAllowed, assertColumnAllowed } from '../guards/ado-guard.js'
import { paginate, resolveTagIds, shapeCard, type ApiCard } from '../shape.js'

interface BoardFullColumn {
  id: number
  cards: ApiCard[]
}

interface BoardFull {
  columns: BoardFullColumn[]
}

export const priorityInput = z.enum(['low', 'medium', 'high', 'urgent']).nullable()
  .describe('Prioridade: low, medium, high, urgent (null remove)')

export const shapeInputs = {
  mode: z.enum(['summary', 'full']).optional()
    .describe('summary (padrão): id, título, coluna, prioridade, prazo, bloqueadores, nomes das tags. full: o objeto completo'),
  fields: z.array(z.string()).optional()
    .describe('Campos exatos a devolver por card (ex.: ["id","title","dueDate"]); tem precedência sobre mode'),
  limit: z.number().int().min(1).max(500).optional().describe('Máximo de cards (padrão 100)'),
  offset: z.number().int().min(0).optional().describe('Pular os N primeiros (paginação; veja nextOffset na resposta)')
}

const newCardFields = {
  description: z.string().optional().describe('Descrição em markdown'),
  dueDate: z.string().datetime().optional().describe('Prazo (ISO 8601)'),
  priority: priorityInput.optional(),
  tagIds: z.array(z.number().int().positive()).optional().describe('IDs de tags do board'),
  tagNames: z.array(z.string().min(1)).optional().describe('Nomes de tags do board (alternativa a tagIds; precisam existir)')
}

type NewCardInput = {
  description?: string
  dueDate?: string
  priority?: 'low' | 'medium' | 'high' | 'urgent' | null
  tagIds?: number[]
  tagNames?: string[]
}

async function createCardIn(columnId: number, title: string, input: NewCardInput) {
  await assertColumnAllowed(columnId)
  const { tagNames, ...rest } = input
  const tagIds = await resolveTagIds(columnId, input.tagIds, tagNames)
  return apiFetch<ApiCard>('/cards', {
    method: 'POST',
    body: JSON.stringify({ ...rest, columnId, title, ...(tagIds.length ? { tagIds } : {}) })
  })
}

const cardPatch = {
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  columnId: z.number().int().positive().optional().describe('Mover o card para esta coluna'),
  dueDate: z.string().datetime().nullable().optional(),
  priority: priorityInput.optional(),
  archived: z.boolean().optional()
}

type CardPatch = {
  title?: string
  description?: string
  columnId?: number
  dueDate?: string | null
  priority?: 'low' | 'medium' | 'high' | 'urgent' | null
  archived?: boolean
}

export function registerCardTools(server: McpServer) {
  server.registerTool(
    'clicklocal_list_cards',
    {
      title: 'Listar cards de um board',
      description: 'Lista os cards (de topo) de um board, em formato resumido por padrão, com filtro por coluna e paginação. Para buscar por texto, tag, prioridade, prazo ou bloqueio em todos os boards, use clicklocal_search_cards.',
      inputSchema: {
        boardId: z.number().int().positive().describe('ID do board'),
        columnId: z.number().int().positive().optional().describe('Filtra apenas cards desta coluna'),
        includeArchived: z.boolean().optional().describe('Se true, inclui cards arquivados (padrão: false)'),
        ...shapeInputs
      }
    },
    async ({ boardId, columnId, includeArchived, mode, fields, limit, offset }) => {
      try {
        await assertBoardAllowed(boardId)
        const full = await apiFetch<BoardFull>(`/boards/${boardId}/full`)
        let cards = full.columns.flatMap(c => c.cards.map(card => ({ ...card, columnId: c.id })))
        if (columnId !== undefined) cards = cards.filter(c => c.columnId === columnId)

        if (includeArchived) {
          let archived = await apiFetch<ApiCard[]>(`/boards/${boardId}/archived-cards`)
          if (columnId !== undefined) archived = archived.filter(c => c.columnId === columnId)
          cards = [...cards, ...archived.map(c => ({ ...c, archived: true }))]
        }

        const page = paginate(cards.map(card => shapeCard(card, mode, fields)), limit, offset)
        return jsonResult(page)
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_get_card',
    {
      title: 'Obter card',
      description: 'Retorna os detalhes de um card: descrição, comentários, subtarefas, tags, prioridade, dependências (blockedBy/blocking), filhos e vínculo com Azure DevOps se houver.',
      inputSchema: {
        cardId: z.number().int().positive().describe('ID do card')
      }
    },
    async ({ cardId }) => {
      try {
        return jsonResult(await assertCardAllowed(cardId))
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_create_card',
    {
      title: 'Criar card',
      description: 'Cria um card numa coluna, já com descrição, prazo, prioridade e tags se quiser. Para vários cards de uma vez, use clicklocal_batch_create_cards.',
      inputSchema: {
        columnId: z.number().int().positive().describe('ID da coluna onde o card será criado'),
        title: z.string().min(1).describe('Título do card'),
        ...newCardFields
      }
    },
    async ({ columnId, title, ...input }) => {
      try {
        return jsonResult(await createCardIn(columnId, title, input))
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_create_child_card',
    {
      title: 'Criar sub-card',
      description: 'Cria um card filho de um card existente, com descrição, prazo, prioridade, tags e coluna opcionais (por padrão vai para a coluna do pai). Todo card precisa de descrição: objetivo, contexto, o que fazer e critérios de aceite.',
      inputSchema: {
        parentCardId: z.number().int().positive().describe('ID do card pai'),
        title: z.string().min(1).describe('Título do card filho'),
        columnId: z.number().int().positive().optional().describe('Coluna do filho (do mesmo board do pai); padrão: a coluna do pai'),
        ...newCardFields
      }
    },
    async ({ parentCardId, title, columnId, tagNames, ...input }) => {
      try {
        const parent = await assertCardAllowed(parentCardId)
        const targetColumn = columnId ?? parent.columnId
        if (columnId !== undefined) await assertColumnAllowed(columnId)
        const tagIds = await resolveTagIds(targetColumn, input.tagIds, tagNames)
        const card = await apiFetch(`/cards/${parentCardId}/children`, {
          method: 'POST',
          body: JSON.stringify({ ...input, title, ...(columnId ? { columnId } : {}), ...(tagIds.length ? { tagIds } : {}) })
        })
        return jsonResult(card)
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_update_card',
    {
      title: 'Atualizar card',
      description: 'Atualiza título, descrição, prazo, prioridade, arquivamento ou move o card para outra coluna. Mover um card bloqueado para uma etapa posterior é permitido, mas a resposta traz "warnings": avise o usuário.',
      inputSchema: {
        cardId: z.number().int().positive().describe('ID do card'),
        ...cardPatch
      }
    },
    async ({ cardId, ...patch }) => {
      try {
        if (Object.keys(patch).length === 0) {
          throw new Error('Informe ao menos um campo para atualizar (title, description, columnId, dueDate, priority ou archived).')
        }
        await assertCardAllowed(cardId)
        if (patch.columnId !== undefined) await assertColumnAllowed(patch.columnId)

        const card = await apiFetch(`/cards/${cardId}`, {
          method: 'PATCH',
          body: JSON.stringify(patch)
        })
        return jsonResult(card)
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_batch_create_cards',
    {
      title: 'Criar vários cards',
      description: 'Cria vários cards numa chamada (até 50), cada um com coluna, título e campos opcionais. Para sub-cards, informe parentCardId. Continua após falhas e devolve o resultado de cada item.',
      inputSchema: {
        cards: z.array(z.object({
          columnId: z.number().int().positive().optional().describe('Coluna (obrigatória sem parentCardId)'),
          parentCardId: z.number().int().positive().optional().describe('Cria como filho deste card'),
          title: z.string().min(1),
          ...newCardFields
        })).min(1).max(50)
      }
    },
    async ({ cards }) => {
      try {
        const results = []
        for (const [index, item] of cards.entries()) {
          const { columnId, parentCardId, title, tagNames, ...input } = item
          try {
            let card: ApiCard
            if (parentCardId) {
              const parent = await assertCardAllowed(parentCardId)
              const target = columnId ?? parent.columnId
              await assertColumnAllowed(target)
              const tagIds = await resolveTagIds(target, input.tagIds, tagNames)
              card = await apiFetch<ApiCard>(`/cards/${parentCardId}/children`, {
                method: 'POST',
                body: JSON.stringify({ ...input, title, ...(columnId ? { columnId } : {}), ...(tagIds.length ? { tagIds } : {}) })
              })
            } else {
              if (!columnId) throw new Error('columnId ou parentCardId é obrigatório')
              card = await createCardIn(columnId, title, { ...input, tagNames })
            }
            results.push({ index, ok: true, id: card.id, title: card.title, columnId: card.columnId })
          } catch (err) {
            results.push({ index, ok: false, title, error: err instanceof Error ? err.message : String(err) })
          }
        }
        return jsonResult({ created: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, results })
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_batch_update_cards',
    {
      title: 'Atualizar vários cards',
      description: 'Aplica mudanças a vários cards numa chamada (até 100): mover de coluna, arquivar, prioridade, prazo, adicionar/remover tags. Cada item tem seu cardId e os campos a mudar. Continua após falhas e devolve o resultado (e avisos de bloqueio) de cada item.',
      inputSchema: {
        updates: z.array(z.object({
          cardId: z.number().int().positive(),
          columnId: z.number().int().positive().optional(),
          archived: z.boolean().optional(),
          priority: priorityInput.optional(),
          dueDate: z.string().datetime().nullable().optional(),
          title: z.string().min(1).optional(),
          addTagIds: z.array(z.number().int().positive()).optional().describe('Tags a adicionar'),
          removeTagIds: z.array(z.number().int().positive()).optional().describe('Tags a remover')
        })).min(1).max(100)
      }
    },
    async ({ updates }) => {
      try {
        const results = []
        for (const { cardId, addTagIds, removeTagIds, ...patch } of updates) {
          try {
            await assertCardAllowed(cardId)
            if (patch.columnId !== undefined) await assertColumnAllowed(patch.columnId)
            let warnings: string[] | undefined
            if (Object.keys(patch).length) {
              const updated = await apiFetch<{ warnings?: string[] }>(`/cards/${cardId}`, { method: 'PATCH', body: JSON.stringify(patch satisfies CardPatch) })
              warnings = updated.warnings
            }
            for (const tagId of addTagIds ?? []) {
              await apiFetch(`/cards/${cardId}/tags`, { method: 'POST', body: JSON.stringify({ tagId }) })
            }
            for (const tagId of removeTagIds ?? []) {
              await apiFetch(`/cards/${cardId}/tags/${tagId}`, { method: 'DELETE' })
            }
            results.push({ cardId, ok: true, ...(warnings?.length ? { warnings } : {}) })
          } catch (err) {
            results.push({ cardId, ok: false, error: err instanceof Error ? err.message : String(err) })
          }
        }
        return jsonResult({ updated: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, results })
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_delete_card',
    {
      title: 'Excluir card',
      description: 'Exclui um card e seus cards filhos (vai para a lixeira, restaurável por 30 dias com clicklocal_restore_trash_item). NUNCA use sem um pedido explícito do usuário para excluir este card; para tirar do caminho, prefira arquivar (clicklocal_update_card com archived: true). Falha se o card estiver vinculado ao Azure DevOps.',
      inputSchema: {
        cardId: z.number().int().positive().describe('ID do card')
      }
    },
    async ({ cardId }) => {
      try {
        await assertCardAllowed(cardId)
        const { trashItemId } = await apiFetch<{ trashItemId: number }>(`/cards/${cardId}`, { method: 'DELETE' })
        return textResult(`Card ${cardId} movido para a lixeira (item ${trashItemId}).`)
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_reorder_cards',
    {
      title: 'Reordenar cards de uma coluna',
      description: 'Define a ordem dos cards de uma coluna (de cima para baixo). Informe os IDs na ordem desejada; cards de outras colunas do mesmo board informados aqui são movidos para esta coluna. Para reordenar sem perder cards, inclua todos os cards atuais da coluna (veja clicklocal_list_cards).',
      inputSchema: {
        boardId: z.number().int().positive().describe('ID do board'),
        columnId: z.number().int().positive().describe('ID da coluna de destino'),
        orderedCardIds: z.array(z.number().int().positive()).min(1).describe('IDs dos cards na nova ordem, do topo para baixo')
      }
    },
    async ({ boardId, columnId, orderedCardIds }) => {
      try {
        await assertBoardAllowed(boardId)
        if (new Set(orderedCardIds).size !== orderedCardIds.length) {
          throw new Error('orderedCardIds contém IDs repetidos.')
        }
        const full = await apiFetch<BoardFull>(`/boards/${boardId}/full`)
        if (!full.columns.some(c => c.id === columnId)) {
          throw new Error(`A coluna ${columnId} não pertence ao board ${boardId}.`)
        }
        const boardCardIds = new Set(full.columns.flatMap(c => c.cards.map(card => card.id)))
        const unknown = orderedCardIds.filter(id => !boardCardIds.has(id))
        if (unknown.length > 0) {
          throw new Error(`Cards não encontrados (ou arquivados) no board ${boardId}: ${unknown.join(', ')}.`)
        }

        const result = await apiFetch<{ failures?: unknown[], warnings?: { message: string }[] }>('/cards/reorder', {
          method: 'PATCH',
          body: JSON.stringify(orderedCardIds.map((id, i) => ({ id, columnId, position: (i + 1) * 1000 })))
        })
        const failures = result?.failures ?? []
        const warnings = (result?.warnings ?? []).map(w => w.message)
        const text = failures.length > 0
          ? `Reordenação parcial; alguns cards foram revertidos:\n${toJson(failures)}`
          : `Cards da coluna ${columnId} reordenados: ${orderedCardIds.join(', ')}.`
        return textResult(warnings.length ? `${text}\nAvisos: ${warnings.join(' | ')}` : text)
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_list_card_activity',
    {
      title: 'Histórico de atividade do card',
      description: 'Lista o histórico de atividades de um card (criação, movimentações, edições, etc.). "actor" diz quem fez: null é o usuário na interface web, senão o agente via MCP.',
      inputSchema: {
        cardId: z.number().int().positive().describe('ID do card')
      }
    },
    async ({ cardId }) => {
      try {
        await assertCardAllowed(cardId)
        return jsonResult(await apiFetch(`/cards/${cardId}/activity`))
      } catch (err) {
        return toToolError(err)
      }
    }
  )
}
