export interface DocsNavItem {
  label: string
  to: string
  icon: string
  summary: string
}

export interface DocsNavGroup {
  title: string
  items: DocsNavItem[]
}

export const docsNav: DocsNavGroup[] = [
  {
    title: 'Começando',
    items: [
      { label: 'Visão geral', to: '/docs', icon: 'i-lucide-house', summary: 'Instalação e visão geral das funcionalidades' }
    ]
  },
  {
    title: 'Uso',
    items: [
      { label: 'Boards, colunas e cards', to: '/docs/boards', icon: 'i-lucide-layout-dashboard', summary: 'Colunas, cards, prioridade, dependências e WIP' },
      { label: 'Editor Markdown e Mermaid', to: '/docs/editor', icon: 'i-lucide-file-pen', summary: 'Escrita em Markdown, diagramas e fórmulas' },
      { label: 'Views, filtros e busca', to: '/docs/views', icon: 'i-lucide-list-filter', summary: 'Kanban, lista, calendário, filtros e busca global' },
      { label: 'Tempo e atividade', to: '/docs/tempo-atividade', icon: 'i-lucide-timer', summary: 'Cronômetro, comentários, histórico e autoria' },
      { label: 'Relatórios e métricas', to: '/docs/metricas', icon: 'i-lucide-chart-column', summary: 'Horas, lead e cycle time, throughput, CFD e dashboard' },
      { label: 'Atalhos de teclado', to: '/docs/atalhos', icon: 'i-lucide-keyboard', summary: 'Todos os atalhos do app e do editor' },
      { label: 'Azure DevOps', to: '/docs/azure-devops', icon: 'i-lucide-plug-zap', summary: 'Sincronização com work items' },
      { label: 'Backup e restauração', to: '/docs/backup', icon: 'i-lucide-database-backup', summary: 'Backups automáticos, lixeira e anexos órfãos' }
    ]
  },
  {
    title: 'Integração MCP',
    items: [
      { label: 'Guia rápido', to: '/docs/mcp', icon: 'i-lucide-bot', summary: 'Como conectar um agente de IA' },
      { label: 'Referência das tools', to: '/docs/mcp-tools', icon: 'i-lucide-wrench', summary: 'Todas as tools e seus parâmetros' },
      { label: 'Skill de tasks', to: '/docs/mcp-skill', icon: 'i-lucide-workflow', summary: 'Regras para o agente executar tasks do board' },
      { label: 'Segurança e limites', to: '/docs/mcp-seguranca', icon: 'i-lucide-shield-check', summary: 'O que o MCP pode e não pode fazer' }
    ]
  }
]
