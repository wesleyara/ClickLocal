<script setup lang="ts">
import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip } from 'chart.js'
import { Bar } from 'vue-chartjs'
import { PALETTE } from '~/utils/palette'

ChartJS.register(BarElement, CategoryScale, LinearScale, Tooltip, Legend)

const props = defineProps<{ from: string, to: string, boardId: number | null }>()

const { data, pending, error } = useMetricsReport<{ actors: ActorRow[] }>('/api/reports/actors', () => ({ from: props.from, to: props.to, boardId: props.boardId }))

const actors = computed(() => data.value?.actors ?? [])
const label = (actor: string | null) => actor ?? 'Você'

const chartData = computed(() => ({
  labels: actors.value.map(a => label(a.actor)),
  datasets: [
    { label: 'Criados', backgroundColor: PALETTE[0], data: actors.value.map(a => a.created) },
    { label: 'Movidos', backgroundColor: PALETTE[1], data: actors.value.map(a => a.moved) },
    { label: 'Concluídos', backgroundColor: PALETTE[5], data: actors.value.map(a => a.completed) },
    { label: 'Comentários', backgroundColor: PALETTE[2], data: actors.value.map(a => a.comments) }
  ]
}))

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  indexAxis: 'y' as const,
  scales: { x: { beginAtZero: true, ticks: { precision: 0 } } }
}
</script>

<template>
  <div>
    <p
      v-if="error"
      class="text-sm text-error mb-4"
    >
      {{ error }}
    </p>

    <div
      v-if="actors.length"
      class="border border-default rounded-2xl p-4 mb-6"
    >
      <div :style="{ height: `${Math.max(160, actors.length * 64)}px` }">
        <Bar
          :data="chartData"
          :options="chartOptions"
        />
      </div>
    </div>

    <div class="border border-default rounded-2xl overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="bg-elevated text-muted text-xs">
          <tr>
            <th class="text-left font-medium px-4 py-2">
              Quem
            </th>
            <th class="text-right font-medium px-4 py-2">
              Criados
            </th>
            <th class="text-right font-medium px-4 py-2">
              Movidos
            </th>
            <th class="text-right font-medium px-4 py-2">
              Concluídos
            </th>
            <th class="text-right font-medium px-4 py-2">
              Comentários
            </th>
            <th class="text-right font-medium px-4 py-2">
              Horas
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in actors"
            :key="row.actor ?? ''"
            class="border-t border-default"
          >
            <td class="px-4 py-2">
              <AgentBadge
                v-if="row.actor"
                :actor="row.actor"
              />
              <span
                v-else
                class="inline-flex items-center gap-1 font-medium"
              >
                <UIcon
                  name="i-lucide-user"
                  class="size-3.5 text-muted"
                />
                Você
              </span>
            </td>
            <td class="px-4 py-2 text-right">
              {{ row.created }}
            </td>
            <td class="px-4 py-2 text-right">
              {{ row.moved }}
            </td>
            <td class="px-4 py-2 text-right">
              {{ row.completed }}
            </td>
            <td class="px-4 py-2 text-right">
              {{ row.comments }}
            </td>
            <td class="px-4 py-2 text-right font-medium whitespace-nowrap">
              {{ formatDuration(row.trackedMs) }}
            </td>
          </tr>
          <tr v-if="!actors.length">
            <td
              colspan="6"
              class="px-4 py-6 text-center text-muted"
            >
              {{ pending ? 'Carregando…' : 'Nenhuma atividade neste período.' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="text-xs text-muted mt-3">
      Agentes são identificados pelo nome que o MCP envia (agente/projeto). Horas registradas antes desta versão aparecem como suas.
    </p>
  </div>
</template>
