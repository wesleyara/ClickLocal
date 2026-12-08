import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { toJson } from '../format.js'
import { apiFetch } from '../http-client.js'
import { shapeCard, type ApiCard } from '../shape.js'
import { toToolError } from '../errors.js'
import { assertBoardAllowed, getAdoProtectedBoardId } from '../guards/ado-guard.js'

interface BoardSummary {
  id: number
  [key: string]: unknown
}

export function registerBoardTools(server: McpServer) {
  server.registerTool(
    'clicklocal_list_boards',
    {
      title: 'Listar boards',
      description: 'Lista todos os boards do ClickLocal (exceto o board gerenciado pela integração com Azure DevOps, que não é acessível via MCP).',
      inputSchema: {}
    },
    async () => {
      try {
        const boards = await apiFetch<BoardSummary[]>('/boards')
        const protectedBoardId = await getAdoProtectedBoardId()
        const visible = boards.filter(b => b.id !== protectedBoardId)
        return { content: [{ type: 'text', text: toJson(visible) }] }
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_get_board',
    {
      title: 'Obter board',
      description: 'Retorna um board com suas colunas (id, nome, categoria todo/doing/done, limite WIP, total de cards) e, conforme cardMode, os cards não arquivados: "columns" só colunas (ideal para achar IDs de coluna), "summary" (padrão) cards resumidos, "full" tudo.',
      inputSchema: {
        boardId: z.number().int().positive().describe('ID do board'),
        cardMode: z.enum(['columns', 'summary', 'full']).optional().describe('columns | summary (padrão) | full'),
        fields: z.array(z.string()).optional().describe('Campos exatos de cada card (tem precedência sobre cardMode summary/full)'),
        cardsPerColumn: z.number().int().min(0).max(500).optional().describe('Máximo de cards por coluna (padrão: todos)')
      }
    },
    async ({ boardId, cardMode = 'summary', fields, cardsPerColumn }) => {
      try {
        await assertBoardAllowed(boardId)
        const { board, columns } = await apiFetch<{ board: Record<string, unknown>, columns: (Record<string, unknown> & { cards: ApiCard[] })[] }>(`/boards/${boardId}/full`)
        const shaped = columns.map(({ cards, ...column }) => ({
          id: column.id,
          name: column.name,
          category: column.category,
          ...(column.wipLimit ? { wipLimit: column.wipLimit } : {}),
          ...(column.adoStateCategory ? { adoStateCategory: column.adoStateCategory } : {}),
          cardCount: cards.length,
          ...(cardMode === 'columns'
            ? {}
            : { cards: cards.slice(0, cardsPerColumn ?? cards.length).map(card => shapeCard(card, cardMode, fields)) })
        }))
        return { content: [{ type: 'text', text: toJson({ board: { id: board.id, name: board.name, description: board.description }, columns: shaped }) }] }
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_list_board_tags',
    {
      title: 'Listar tags do board',
      description: 'Lista as tags disponíveis em um board.',
      inputSchema: {
        boardId: z.number().int().positive().describe('ID do board')
      }
    },
    async ({ boardId }) => {
      try {
        await assertBoardAllowed(boardId)
        const tags = await apiFetch(`/boards/${boardId}/tags`)
        return { content: [{ type: 'text', text: toJson(tags) }] }
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_create_board_tag',
    {
      title: 'Criar tag no board',
      description: 'Cria uma nova tag em um board.',
      inputSchema: {
        boardId: z.number().int().positive().describe('ID do board'),
        name: z.string().min(1).describe('Nome da tag'),
        color: z.string().min(1).describe('Cor da tag (ex: hex #6d5ce8)')
      }
    },
    async ({ boardId, name, color }) => {
      try {
        await assertBoardAllowed(boardId)
        const tag = await apiFetch(`/boards/${boardId}/tags`, {
          method: 'POST',
          body: JSON.stringify({ name, color })
        })
        return { content: [{ type: 'text', text: toJson(tag) }] }
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_list_archived_cards',
    {
      title: 'Listar cards arquivados',
      description: 'Lista os cards arquivados de um board.',
      inputSchema: {
        boardId: z.number().int().positive().describe('ID do board')
      }
    },
    async ({ boardId }) => {
      try {
        await assertBoardAllowed(boardId)
        const cards = await apiFetch(`/boards/${boardId}/archived-cards`)
        return { content: [{ type: 'text', text: toJson(cards) }] }
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_create_board',
    {
      title: 'Criar board',
      description: 'Cria um novo board, opcionalmente a partir de um template (veja clicklocal_list_board_templates).',
      inputSchema: {
        name: z.string().min(1).describe('Nome do board'),
        description: z.string().optional().describe('Descrição (opcional)'),
        templateId: z.string().optional().describe('ID do template a aplicar (opcional)')
      }
    },
    async ({ name, description, templateId }) => {
      try {
        const board = await apiFetch('/boards', {
          method: 'POST',
          body: JSON.stringify({ name, description, templateId })
        })
        return { content: [{ type: 'text', text: toJson(board) }] }
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_update_board',
    {
      title: 'Atualizar board',
      description: 'Renomeia um board e/ou altera sua descrição.',
      inputSchema: {
        boardId: z.number().int().positive().describe('ID do board'),
        name: z.string().min(1).optional(),
        description: z.string().nullable().optional().describe('Nova descrição, ou null para limpar')
      }
    },
    async ({ boardId, ...patch }) => {
      try {
        if (Object.keys(patch).length === 0) {
          throw new Error('Informe name e/ou description para atualizar.')
        }
        await assertBoardAllowed(boardId)
        const board = await apiFetch(`/boards/${boardId}`, {
          method: 'PATCH',
          body: JSON.stringify(patch)
        })
        return { content: [{ type: 'text', text: toJson(board) }] }
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_delete_board',
    {
      title: 'Excluir board',
      description: 'Exclui um board com todas as suas colunas e cards (vai para a lixeira, restaurável por 30 dias com clicklocal_restore_trash_item). NUNCA use sem um pedido explícito do usuário para excluir este board.',
      inputSchema: {
        boardId: z.number().int().positive().describe('ID do board')
      }
    },
    async ({ boardId }) => {
      try {
        await assertBoardAllowed(boardId)
        const { trashItemId } = await apiFetch<{ trashItemId: number }>(`/boards/${boardId}`, { method: 'DELETE' })
        return { content: [{ type: 'text', text: `Board ${boardId} movido para a lixeira (item ${trashItemId}).` }] }
      } catch (err) {
        return toToolError(err)
      }
    }
  )
}
