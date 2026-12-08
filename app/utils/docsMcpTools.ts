export interface McpTool {
  name: string
  params: string
  description: string
}

export interface McpToolGroup {
  title: string
  tools: McpTool[]
}

/** Mirrors `mcp-server/src/tools/*.ts`. Params ending in `?` are optional. */
export const mcpToolGroups: McpToolGroup[] = [
  {
    title: 'Boards',
    tools: [
      { name: 'clicklocal_list_boards', params: 'nenhum', description: 'Lista os boards (exceto o do Azure DevOps)' },
      { name: 'clicklocal_get_board', params: 'boardId, cardMode?, fields?, cardsPerColumn?', description: 'Board com colunas (categoria, WIP) e cards não arquivados. cardMode: columns (só colunas), summary (padrão) ou full' },
      { name: 'clicklocal_list_board_tags', params: 'boardId', description: 'Lista as tags do board' },
      { name: 'clicklocal_create_board_tag', params: 'boardId, name, color', description: 'Cria tag; a cor é um hex, como #6d5ce8' },
      { name: 'clicklocal_list_archived_cards', params: 'boardId', description: 'Lista os cards arquivados' },
      { name: 'clicklocal_create_board', params: 'name, description?, templateId?', description: 'Cria um board, opcionalmente a partir de um template' },
      { name: 'clicklocal_update_board', params: 'boardId, name?, description?', description: 'Renomeia ou altera a descrição (informe ao menos um)' },
      { name: 'clicklocal_delete_board', params: 'boardId', description: 'Move o board, com colunas e cards, para a lixeira' },
      { name: 'clicklocal_update_board_tag', params: 'boardId, tagId, name?, color?', description: 'Renomeia ou recolore a tag' },
      { name: 'clicklocal_delete_board_tag', params: 'boardId, tagId', description: 'Exclui a tag' }
    ]
  },
  {
    title: 'Lixeira',
    tools: [
      { name: 'clicklocal_list_trash', params: 'nenhum', description: 'Lista o que foi excluído e ainda pode ser restaurado (30 dias)' },
      { name: 'clicklocal_restore_trash_item', params: 'trashItemId', description: 'Restaura um board, coluna ou card com tudo que havia nele' }
    ]
  },
  {
    title: 'Colunas',
    tools: [
      { name: 'clicklocal_create_column', params: 'boardId, name', description: 'Cria uma coluna no fim do board' },
      { name: 'clicklocal_update_column', params: 'columnId, name?, color?, category?, wipLimit?', description: 'Renomeia, recolore, define a categoria (todo/doing/done) ou o limite WIP' },
      { name: 'clicklocal_delete_column', params: 'columnId', description: 'Move a coluna e seus cards para a lixeira' },
      { name: 'clicklocal_reorder_columns', params: 'boardId, orderedColumnIds', description: 'Define a ordem das colunas; informe todas' }
    ]
  },
  {
    title: 'Templates de board',
    tools: [
      { name: 'clicklocal_list_board_templates', params: 'nenhum', description: 'Lista os templates' },
      { name: 'clicklocal_create_board_template', params: 'boardId, name', description: 'Salva um board como template' },
      { name: 'clicklocal_delete_board_template', params: 'templateId', description: 'Exclui um template personalizado' }
    ]
  },
  {
    title: 'Cards',
    tools: [
      { name: 'clicklocal_list_cards', params: 'boardId, columnId?, includeArchived?, mode?, fields?, limit?, offset?', description: 'Lista cards resumidos e paginados (mode full para o objeto completo)' },
      { name: 'clicklocal_search_cards', params: 'q?, boardId?, columnId?, category?, priority?, tagIds?, tags?, blocked?, due?, parentId?, includeArchived?, sort?, mode?, fields?, limit?, offset?', description: 'Busca em todos os boards por texto (título, descrição, comentários), tags, etapa, prioridade, prazo e bloqueio' },
      { name: 'clicklocal_get_card', params: 'cardId', description: 'Detalhes: tags, prioridade, dependências, filhos e vínculo com o ADO, se houver' },
      { name: 'clicklocal_create_card', params: 'columnId, title, description?, dueDate?, priority?, tagIds?, tagNames?', description: 'Cria um card completo; a descrição é Markdown' },
      { name: 'clicklocal_create_child_card', params: 'parentCardId, title, columnId?, description?, dueDate?, priority?, tagIds?, tagNames?', description: 'Cria um card filho, por padrão na coluna do pai' },
      { name: 'clicklocal_update_card', params: 'cardId, title?, description?, columnId?, dueDate?, priority?, archived?', description: 'Edita, move de coluna ou arquiva. Mover card bloqueado devolve warnings. dueDate é ISO 8601 ou null' },
      { name: 'clicklocal_batch_create_cards', params: 'cards[]', description: 'Cria até 50 cards (ou sub-cards) numa chamada' },
      { name: 'clicklocal_batch_update_cards', params: 'updates[]', description: 'Move, arquiva, muda prioridade/prazo e tagueia até 100 cards numa chamada' },
      { name: 'clicklocal_next_task', params: 'boardId, limit?', description: 'Próximas tasks desbloqueadas em colunas "todo", por prioridade, prazo e ordem' },
      { name: 'clicklocal_delete_card', params: 'cardId', description: 'Move o card e seus filhos para a lixeira' },
      { name: 'clicklocal_reorder_cards', params: 'boardId, columnId, orderedCardIds', description: 'Define a ordem dos cards da coluna; cards de outras colunas do board são movidos para ela' },
      { name: 'clicklocal_list_card_activity', params: 'cardId', description: 'Histórico de atividade do card' }
    ]
  },
  {
    title: 'Dependências',
    tools: [
      { name: 'clicklocal_list_dependencies', params: 'cardId', description: 'Bloqueadores (blockedBy) e cards que este bloqueia (blocking)' },
      { name: 'clicklocal_add_dependency', params: 'cardId, blockerId', description: 'cardId fica bloqueado por blockerId (recusa ciclos; só avisa, não impede mover)' },
      { name: 'clicklocal_remove_dependency', params: 'cardId, blockerId', description: 'Remove o bloqueio' }
    ]
  },
  {
    title: 'Tags em cards',
    tools: [
      { name: 'clicklocal_attach_tag_to_card', params: 'cardId, tagId', description: 'Associa uma tag existente' },
      { name: 'clicklocal_detach_tag_from_card', params: 'cardId, tagId', description: 'Remove a associação' }
    ]
  },
  {
    title: 'Subtarefas',
    tools: [
      { name: 'clicklocal_create_subtask', params: 'cardId, title', description: 'Cria uma subtarefa' },
      { name: 'clicklocal_update_subtask', params: 'cardId, subtaskId, title?, completed?', description: 'Renomeia e/ou marca como concluída (informe ao menos um)' },
      { name: 'clicklocal_delete_subtask', params: 'cardId, subtaskId', description: 'Exclui a subtarefa' },
      { name: 'clicklocal_reorder_subtasks', params: 'cardId, orderedSubtaskIds', description: 'Define a ordem das subtarefas; informe todas' }
    ]
  },
  {
    title: 'Comentários',
    tools: [
      { name: 'clicklocal_list_comments', params: 'cardId', description: 'Lista os comentários' },
      { name: 'clicklocal_add_comment', params: 'cardId, body', description: 'Adiciona comentário em Markdown' },
      { name: 'clicklocal_update_comment', params: 'cardId, commentId, body', description: 'Edita o comentário' },
      { name: 'clicklocal_delete_comment', params: 'cardId, commentId', description: 'Exclui o comentário' }
    ]
  },
  {
    title: 'Horas',
    tools: [
      { name: 'clicklocal_list_time_entries', params: 'cardId', description: 'Lista os registros de tempo' },
      { name: 'clicklocal_start_timer', params: 'cardId, stopOthers?', description: 'Inicia o timer do card (aparece ao vivo no board). Só um roda por vez: com outro ativo falha, salvo stopOthers' },
      { name: 'clicklocal_stop_timer', params: 'cardId', description: 'Para o timer em andamento do card e grava a duração' },
      { name: 'clicklocal_log_time_entry', params: 'cardId, startedAt, durationMs, note?', description: 'Registra horas. startedAt é ISO 8601 e durationMs está em milissegundos' },
      { name: 'clicklocal_delete_time_entry', params: 'cardId, timeEntryId', description: 'Exclui o registro. Falha se já foi enviado ao ADO' },
      { name: 'clicklocal_update_time_entry', params: 'cardId, timeEntryId, startedAt?, durationMs?, note?', description: 'Edita o registro. Falha se já foi enviado ao ADO' },
      { name: 'clicklocal_time_report', params: 'from?, to?, groupBy?, boardId?, tagIds?', description: 'Horas do período agrupadas por dia, board, tag ou card' }
    ]
  },
  {
    title: 'Backup',
    tools: [
      { name: 'clicklocal_backup_snapshot', params: 'nenhum', description: 'Salva um backup completo agora em data/backups (mantém os 10 mais recentes)' }
    ]
  }
]
