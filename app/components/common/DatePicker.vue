<script setup lang="ts">
import { VueDatePicker } from '@vuepic/vue-datepicker'
import '@vuepic/vue-datepicker/dist/main.css'
import { ptBR } from 'date-fns/locale'

/**
 * The platform's date picker (wraps @vuepic/vue-datepicker): pt-BR, themed with the Nuxt UI tokens
 * (see `.dp--theme-*` in main.css), quick presets, picking a day applies it at once.
 * v-model is an ISO string at local noon (same convention as `fromDateInput`), or null.
 * Put the visible trigger in the default slot; without one a small button is rendered.
 */
const props = withDefaults(defineProps<{
  modelValue: string | null
  /** Offer "Sem prazo" and clear. */
  clearable?: boolean
  disabled?: boolean
  placement?: 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end' | 'bottom' | 'top'
}>(), { clearable: true, disabled: false, placement: 'bottom-start' })

const emit = defineEmits<{ 'update:modelValue': [value: string | null] }>()

const colorMode = useColorMode()

function atNoon(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12)
}

const value = computed(() => props.modelValue ? new Date(props.modelValue) : null)

function onUpdate(next: Date | Date[] | null) {
  const date = Array.isArray(next) ? next[0] ?? null : next
  const iso = date ? atNoon(date).toISOString() : null
  if (toDateInput(iso) === toDateInput(props.modelValue)) return
  emit('update:modelValue', iso)
}

const presets = computed(() => {
  const today = atNoon(new Date())
  const plus = (days: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, 12)
  // next Monday (or the one after, if today is Monday)
  const nextMonday = plus(((8 - today.getDay()) % 7) || 7)
  return [
    { label: 'Hoje', value: today },
    { label: 'Amanhã', value: plus(1) },
    { label: 'Próxima segunda', value: nextMonday },
    { label: 'Em 1 semana', value: plus(7) }
  ]
})

const picker = useTemplateRef<{ closeMenu: () => void }>('picker')

function clear() {
  emit('update:modelValue', null)
  picker.value?.closeMenu()
}
</script>

<template>
  <ClientOnly>
    <VueDatePicker
      ref="picker"
      :model-value="value"
      :locale="ptBR"
      :dark="colorMode.value === 'dark'"
      :time-config="{ enableTimePicker: false }"
      :preset-dates="presets"
      :disabled="disabled"
      :floating="{ placement, offset: 6 }"
      :action-row="{ showSelect: false, showCancel: false, showNow: false, showPreview: false }"
      :formats="{ input: 'dd/MM/yyyy' }"
      week-start="0"
      auto-apply
      @update:model-value="onUpdate"
    >
      <template #trigger>
        <slot>
          <UButton
            icon="i-lucide-calendar"
            size="xs"
            color="neutral"
            variant="outline"
            :label="modelValue ? formatDueDate(modelValue) : 'Definir data'"
          />
        </slot>
      </template>
      <template
        v-if="clearable && modelValue"
        #action-extra
      >
        <button
          type="button"
          class="dp-clear-btn"
          @click="clear"
        >
          Remover prazo
        </button>
      </template>
    </VueDatePicker>
    <template #fallback>
      <slot />
    </template>
  </ClientOnly>
</template>
