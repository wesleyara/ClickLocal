<template>
  <div>
    <h1>Views, filtros e busca</h1>

    <h2>Três views do board</h2>
    <p>
      Alterne no topo do board entre <strong>Kanban</strong>, <strong>Lista</strong> e <strong>Calendário</strong>. O app lembra a
      última view usada em cada board; um link com <code>?view=</code> tem prioridade. Fora do board, o botão de voltar no header
      leva ao último board com a mesma view e os mesmos filtros.
    </p>

    <h3>Lista</h3>
    <p>
      Tabela com número, título, status, prioridade e prazo, ordenável pelas colunas. Mostra também os cards filhos, permite criar
      cards, controlar o timer e selecionar vários para ações em lote (mover, marcar com tag, arquivar).
    </p>

    <h3>Calendário</h3>
    <p>
      Cards no dia do prazo. Arraste um card para outro dia para mudar o prazo, ou para <strong>Sem prazo</strong> para removê-lo.
    </p>

    <h2>Filtros</h2>
    <p>
      Filtre por texto, prioridade, tags, prazo e "só bloqueados". Os filtros ativos aparecem como etiquetas removíveis, e
      <strong>Limpar filtros</strong> remove todos.
    </p>

    <h2>Busca global</h2>
    <p>
      <UKbd value="meta" /> <UKbd value="K" /> abre o seletor de boards, que também busca cards em todos os boards pelo título,
      descrição, comentários ou <code>#id</code>.
    </p>

    <h2>Número do card</h2>
    <p>Todo card mostra seu <code>#id</code>. Clicar nele copia o número, útil para pedir uma task a um agente.</p>
  </div>
</template>
