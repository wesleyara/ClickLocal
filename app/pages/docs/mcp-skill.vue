<script setup lang="ts">
// The skill lives in the repo (skills/clicklocal-task/SKILL.md); this page shows that exact file, so they never drift.
// § stands in for a backtick so the comment example can live inside a JS template literal.
import skillTemplate from '~~/skills/clicklocal-task/SKILL.md?raw'

const commentTemplate = `**Sintoma:** a lista de cards não atualizava após mover para outra coluna.
**Causa raiz:** o filtro em cache ignorava o novo columnId.
**Correção:** invalidar o cache ao mover (§app/stores/board.ts§).

**Validação:** lint, typecheck e testes passando; conferido item a item no card.
**Decisões de escopo:** mantive o cache; só corrigi a invalidação.
**Pendências:** verificação visual em dispositivo real.
**Tempo:** 1h12 (2 trechos).`.replaceAll('§', '`')

const flow = `flowchart LR
  T[Não iniciado] -->|ler card, sinalizar início e iniciar timer| P[Em andamento]
  P -.->|pergunta ao usuário ou espera: pausar timer| P
  P -->|implementar e validar| Q{Verificado de fato?}
  Q -->|sim| D[Concluído]
  Q -->|falta verificação| X[Validação]
  P -->|bloqueio| B[Parar timer, comentar e tirar de andamento]
  D --> S[Parar timer]
  X --> S
  S --> C[Comentário obrigatório]`
</script>

<template>
  <div>
    <h1>Skill de tasks</h1>
    <p>
      Com o <NuxtLink to="/docs/mcp">MCP</NuxtLink> configurado, o agente já consegue ler e mover cards. O que garante que ele
      faça isso <strong>sempre do mesmo jeito</strong> é uma <strong>skill</strong>: um arquivo de instruções que ensina o
      agente a tratar "a task 12" como o card 12 do ClickLocal, do começo ao fim.
    </p>
    <p>
      O board atualiza <strong>ao vivo</strong>: cards, colunas, comentários e status alterados pelo agente aparecem na tela
      na hora, sem precisar de F5.
    </p>

    <h2>O que a skill garante</h2>
    <ul>
      <li>O card é <strong>lido por inteiro</strong> (descrição, subtarefas e comentários) antes de qualquer código.</li>
      <li>Ao começar, o card é sinalizado como em andamento (coluna, se o board tiver uma), <strong>antes</strong> de qualquer edição de código.</li>
      <li>Em trabalho longo, o andamento é <strong>comentado</strong> a cada marco, e o resultado é conferido ao final.</li>
      <li>Ao terminar, o card vai para a <strong>coluna certa</strong> (se existir) e recebe um <strong>comentário obrigatório</strong> com o que foi feito.</li>
      <li>A task <strong>só conta como concluída</strong> depois de o card ser atualizado e conferido, inclusive se parar por um bloqueio.</li>
      <li>Verificação que o ambiente não consegue fazer vai para a coluna de validação (ex.: Testing), nunca para concluído.</li>
      <li>O <strong>tempo gasto é medido</strong>: timer iniciado ao começar, pausado ao esperar o usuário ou um bloqueio, retomado ao voltar e <strong>sempre parado</strong> antes de encerrar o turno.</li>
      <li>Trabalho fora do escopo vira um <strong>card novo</strong>, não uma alteração silenciosa.</li>
      <li><strong>Nada é apagado</strong> (board, coluna ou card) sem um pedido explícito do usuário; para tirar um card do caminho, ele é arquivado.</li>
    </ul>

    <h2>Fluxo</h2>
    <DocsMermaid :code="flow" />

    <h2>Como instalar</h2>
    <ol>
      <li>Configure o <NuxtLink to="/docs/mcp">servidor MCP</NuxtLink> no projeto.</li>
      <li>
        Copie <code>skills/clicklocal-task/SKILL.md</code> do repositório do ClickLocal (é o modelo abaixo) para
        <code>.claude/skills/clicklocal-task/SKILL.md</code> no seu projeto (ou para <code>~/.claude/skills/</code>,
        para valer em todos os projetos).
      </li>
      <li>Troque <code>&lt;NOME DO BOARD&gt;</code> pelo nome do board do projeto e ajuste os nomes das colunas.</li>
      <li>Peça ao agente: <em>"implemente a task 12"</em>.</li>
    </ol>

    <DocsCallout
      type="tip"
      title="Um board por projeto"
    >
      É comum ter vários boards no mesmo ClickLocal. Por isso a skill manda o agente confirmar o board pelo
      <strong>nome</strong> com <code>clicklocal_list_boards</code> em vez de assumir um ID.
    </DocsCallout>

    <h2>Modelo de SKILL.md</h2>
    <DocsCode
      :code="skillTemplate"
      lang="markdown"
    />

    <h2>Tools usadas</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Passo</th><th>Tools</th></tr>
        </thead>
        <tbody>
          <tr><td>Localizar board e colunas</td><td><code>clicklocal_list_boards</code>, <code>clicklocal_get_board</code> (<code>cardMode: "columns"</code>)</td></tr>
          <tr><td>Achar o card</td><td><code>clicklocal_get_card</code>, <code>clicklocal_search_cards</code>, <code>clicklocal_next_task</code></td></tr>
          <tr><td>Ler o card</td><td><code>clicklocal_get_card</code>, <code>clicklocal_list_comments</code>, <code>clicklocal_list_dependencies</code></td></tr>
          <tr><td>Começar e fechar</td><td><code>clicklocal_update_card</code> (com <code>columnId</code>)</td></tr>
          <tr><td>Medir o tempo</td><td><code>clicklocal_start_timer</code>, <code>clicklocal_stop_timer</code>, <code>clicklocal_list_time_entries</code>, <code>clicklocal_log_time_entry</code> (fallback)</td></tr>
          <tr><td>Registrar o que foi feito</td><td><code>clicklocal_add_comment</code></td></tr>
          <tr><td>Trabalho fora do escopo</td><td><code>clicklocal_create_card</code></td></tr>
        </tbody>
      </table>
    </div>

    <h2>Exemplo de comentário de fechamento</h2>
    <p>O comentário é Markdown e deve permitir que outra pessoa entenda o que aconteceu sem abrir o código:</p>
    <DocsCode
      :code="commentTemplate"
      lang="markdown"
    />

    <h2>Adaptando ao seu projeto</h2>
    <ul>
      <li>
        <strong>Colunas diferentes:</strong> a skill se adapta às colunas que existirem; se quiser
        fixar nomes específicos, descreva-os no passo 0.
      </li>
      <li>
        <strong>Backlog em arquivos:</strong> se os cards espelham tarefas de um backlog em Markdown no repositório, acrescente um
        passo mandando abrir esse arquivo e fechá-lo também. Mover o card não substitui isso.
      </li>
      <li>
        <strong>Reforço no MCP:</strong> o servidor MCP também envia instruções ao agente com essas mesmas regras, então elas valem mesmo em projetos que ainda não têm a skill.
      </li>
      <li>
        <strong>Comandos de validação:</strong> troque lint, typecheck e testes pelos comandos reais do projeto.
      </li>
      <li>
        <strong>Board do Azure DevOps:</strong> ele é <NuxtLink to="/docs/mcp-seguranca">bloqueado no MCP</NuxtLink>, então a skill
        só funciona em boards locais.
      </li>
    </ul>
  </div>
</template>
