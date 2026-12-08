<script setup lang="ts">
import { BarElement, CategoryScale, Chart as ChartJS, Filler, Legend, LinearScale, LineElement, PointElement, Tooltip } from 'chart.js'
import { Bar, Line } from 'vue-chartjs'

ChartJS.register(BarElement, LineElement, PointElement, Filler, CategoryScale, LinearScale, Tooltip, Legend)

const props = defineProps<{ from: string, to: string, boardId: number | null }>()

const { data, pending, error } = useMetricsReport<FlowReport>('/api/reports/flow', () => ({ from: props.from, to: props.to, boardId: props.boardId }))

const shortDay = (key: string) => key.slice(5).split('-').reverse().join('/')

const throughputData = computed(() => ({
  labels: (data.value?.throughput ?? []).map(t => `Sem. ${shortDay(t.week)}`),
  datasets: [{ label: 'Concluídos', backgroundColor: '#16a34a', data: (data.value?.throughput ?? []).map(t => t.count) }]
}))

const throughputOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: { y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Cards' } } }
}

// stacked from the last stage (bottom) to the first (top), the usual CFD reading
const cfdData = computed(() => {
  const cfd = data.value?.cfd
  if (!cfd) return { labels: [], datasets: [] }
  return {
    labels: cfd.days.map(shortDay),
    datasets: [...cfd.bands].reverse().map(band => ({
      label: band.label,
      data: band.counts,
      borderColor: band.color,
      backgroundColor: `${band.color}99`,
      fill: true,
      pointRadius: 0,
      borderWidth: 1.5,
      tension: 0.2
    }))
  }
})

const cfdOptions = {
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: 'index' as const, intersect: false },
  scales: { y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Cards' } } },
  plugins: { legend: { reverse: true } }
}

const tiles = computed(() => {
  const d = data.value
  return [
    { label: 'Concluídos', value: String(d?.completed.length ?? 0), hint: 'no período' },
    { label: 'Lead time (mediana)', value: formatSpan(d?.leadTime.medianMs ?? null), hint: `média ${formatSpan(d?.leadTime.averageMs ?? null)} · p85 ${formatSpan(d?.leadTime.p85Ms ?? null)}` },
    { label: 'Cycle time (mediana)', value: formatSpan(d?.cycleTime.medianMs ?? null), hint: `média ${formatSpan(d?.cycleTime.averageMs ?? null)} · p85 ${formatSpan(d?.cycleTime.p85Ms ?? null)}` }
  ]
})

const showAll = ref(false)
const completedRows = computed(() => (showAll.value ? data.value?.completed : data.value?.completed.slice(0, 10)) ?? [])
</script>

<template>
  <div>
    <p
      v-if="error"
      class="text-sm text-error mb-4"
    >
      {{ error }}
    </p>

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
      <div
        v-for="tile in tiles"
        :key="tile.label"
        class="border border-default rounded-2xl p-4"
      >
        <p class="text-xs text-muted">
          {{ tile.label }}
        </p>
        <p class="text-2xl font-extrabold tracking-tight">
          {{ tile.value }}
        </p>
        <p class="text-[11px] text-dimmed mt-0.5">
          {{ tile.hint }}
        </p>
      </div>
    </div>
    <p class="text-xs text-muted -mt-3 mb-6">
      Lead time: da criação até a coluna de categoria "feito". Cycle time: da primeira entrada em "em andamento" até "feito".
      Calculados pelo histórico de colunas de cada card.
    </p>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
      <div class="border border-default rounded-2xl p-4">
        <h3 class="font-bold text-sm mb-3">
          Throughput semanal
        </h3>
        <div class="h-64">
          <Bar
            :data="throughputData"
            :options="throughputOptions"
          />
        </div>
      </div>
      <div class="border border-default rounded-2xl p-4">
        <h3 class="font-bold text-sm mb-1">
          Fluxo cumulativo (CFD)
        </h3>
        <p class="text-[11px] text-muted mb-2">
          {{ boardId ? 'Cards por coluna no fim de cada dia' : 'Cards por etapa no fim de cada dia (escolha um board para ver por coluna)' }}
        </p>
        <div class="h-64">
          <Line
            :data="cfdData"
            :options="cfdOptions"
          />
        </div>
      </div>
    </div>

    <h2 class="font-bold mb-3">
      Concluídos no período
    </h2>
    <div class="border border-default rounded-2xl overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="bg-elevated text-muted text-xs">
          <tr>
            <th class="text-left font-medium px-4 py-2">
              Card
            </th>
            <th class="text-right font-medium px-4 py-2 whitespace-nowrap">
              Concluído em
            </th>
            <th class="text-right font-medium px-4 py-2">
              Lead
            </th>
            <th class="text-right font-medium px-4 py-2">
              Cycle
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="card in completedRows"
            :key="card.id"
            class="border-t border-default"
          >
            <td class="px-4 py-2">
              <NuxtLink
                :to="`/boards/${card.boardId}?card=${card.id}`"
                class="text-primary hover:underline"
              >
                <span class="font-mono text-dimmed text-xs me-1">#{{ card.id }}</span>{{ card.title }}
              </NuxtLink>
            </td>
            <td class="px-4 py-2 text-right text-muted whitespace-nowrap">
              {{ new Date(card.completedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) }}
            </td>
            <td class="px-4 py-2 text-right font-medium whitespace-nowrap">
              {{ formatSpan(card.leadMs) }}
            </td>
            <td class="px-4 py-2 text-right whitespace-nowrap">
              {{ formatSpan(card.cycleMs) }}
            </td>
          </tr>
          <tr v-if="!completedRows.length">
            <td
              colspan="4"
              class="px-4 py-6 text-center text-muted"
            >
              {{ pending ? 'Carregando…' : 'Nenhum card concluído neste período.' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <UButton
      v-if="(data?.completed.length ?? 0) > 10"
      size="xs"
      color="neutral"
      variant="ghost"
      class="mt-2"
      :label="showAll ? 'Mostrar menos' : `Mostrar todos (${data?.completed.length})`"
      @click="showAll = !showAll"
    />
  </div>
</template>
