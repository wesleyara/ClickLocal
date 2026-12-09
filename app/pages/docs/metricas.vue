<template>
  <div>
    <h1>Relatórios e métricas</h1>
    <p><NuxtLink to="/reports">Relatórios</NuxtLink> tem três abas, filtráveis por período e board.</p>

    <h2>Tempo</h2>
    <p>Horas registradas por dia, com totais por board, tag ou card.</p>

    <h2>Fluxo</h2>
    <p>
      As métricas vêm do histórico de colunas de cada card e dependem da
      <NuxtLink to="/docs/boards">categoria das colunas</NuxtLink> (a fazer, em andamento, feito).
    </p>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Métrica</th><th>O que mede</th></tr>
        </thead>
        <tbody>
          <tr><td>Lead time</td><td>Da criação do card até chegar a uma coluna "feito"</td></tr>
          <tr><td>Cycle time</td><td>Da primeira entrada em "em andamento" até "feito"</td></tr>
          <tr><td>Throughput semanal</td><td>Cards concluídos por semana</td></tr>
          <tr><td>Fluxo cumulativo (CFD)</td><td>Cards por etapa no fim de cada dia; com um board escolhido, por coluna</td></tr>
        </tbody>
      </table>
    </div>

    <h2>Você e agentes</h2>
    <p>
      Compara cards criados, movidos e concluídos, comentários e horas entre você e cada agente. Agentes são identificados pelo
      nome que o MCP envia (<code>agent/pasta-do-projeto</code>, ou a variável <code>CLICKLOCAL_ACTOR</code>). Horas registradas
      antes dessa identificação aparecem como suas.
    </p>

    <h2>Dashboard na home</h2>
    <p>
      A página inicial resume cards abertos, vencidos e bloqueados, as horas da semana e o timer que está rodando, além dos
      números de cada board.
    </p>
  </div>
</template>
