import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { toJson } from '../format.js'
import { apiFetch } from '../http-client.js'
import { toToolError } from '../errors.js'
import { getAdoProtectedBoardId } from '../guards/ado-guard.js'

interface TrashItem {
  id: number
  boardId: number | null
  [key: string]: unknown
}

/** Items from the Azure DevOps board stay out of reach, like the board itself. */
async function visibleTrash() {
  const [items, protectedBoardId] = await Promise.all([apiFetch<TrashItem[]>('/trash'), getAdoProtectedBoardId()])
  return items.filter(item => protectedBoardId === null || item.boardId !== protectedBoardId)
}

// There is deliberately no tool to delete from the trash for good: only the user does that, in the web UI.
export function registerTrashTools(server: McpServer) {
  server.registerTool(
    'clicklocal_list_trash',
    {
      title: 'Listar lixeira',
      description: 'Lista boards, colunas e cards excluídos que ainda podem ser restaurados (ficam 30 dias na lixeira), do mais recente ao mais antigo.',
      inputSchema: {}
    },
    async () => {
      try {
        return { content: [{ type: 'text', text: toJson(await visibleTrash()) }] }
      } catch (err) {
        return toToolError(err)
      }
    }
  )

  server.registerTool(
    'clicklocal_restore_trash_item',
    {
      title: 'Restaurar da lixeira',
      description: 'Restaura um item da lixeira (board, coluna ou card) com tudo que havia nele: filhos, subtasks, tags, comentários, horas e anexos. Use o id do item da lixeira, não o do card/board.',
      inputSchema: {
        trashItemId: z.number().int().positive().describe('ID do item na lixeira (de clicklocal_list_trash ou do retorno da exclusão)')
      }
    },
    async ({ trashItemId }) => {
      try {
        if (!(await visibleTrash()).some(item => item.id === trashItemId)) {
          throw new Error(`Item ${trashItemId} não está na lixeira`)
        }
        const result = await apiFetch(`/trash/${trashItemId}/restore`, { method: 'POST' })
        return { content: [{ type: 'text', text: toJson(result) }] }
      } catch (err) {
        return toToolError(err)
      }
    }
  )
}
