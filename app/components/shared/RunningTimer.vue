<script setup lang="ts">
/**
 * A ticking hh:mm:ss badge for a running timer. With `fromChild` the timer runs on a subtask
 * (a child card), not on the card itself: shown dimmer, with a branch icon.
 */
const props = defineProps<{ startedAt: string, fromChild?: boolean }>()

const now = ref(Date.now())
let interval: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  now.value = Date.now()
  interval = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})
onBeforeUnmount(() => clearInterval(interval))

const elapsed = computed(() => {
  const totalSeconds = Math.max(0, Math.floor((now.value - new Date(props.startedAt).getTime()) / 1000))
  const h = String(Math.floor(totalSeconds / 3600)).padStart(2, '0')
  const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0')
  const s = String(totalSeconds % 60).padStart(2, '0')
  return `${h}:${m}:${s}`
})
</script>

<template>
  <span
    class="inline-flex items-center gap-1 font-semibold font-mono tabular-nums"
    :class="fromChild ? 'text-primary/70' : 'text-primary'"
    :title="fromChild ? 'Timer rodando em um card filho' : 'Timer rodando'"
  >
    <UIcon
      :name="fromChild ? 'i-lucide-git-branch' : 'i-lucide-clock'"
      class="size-3 animate-pulse"
    />
    {{ elapsed }}
  </span>
</template>
