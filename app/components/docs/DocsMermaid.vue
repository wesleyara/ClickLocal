<script setup lang="ts">
import '@fontsource-variable/recursive'

const props = defineProps<{ code: string }>()

const colorMode = useColorMode()
const container = ref<HTMLElement | null>(null)
const failed = ref(false)
let counter = 0
let natural: { width: number, height: number } | null = null
let observer: ResizeObserver | null = null

/** Biggest zoom over the size mermaid picks on its own: past it the text gets oversized. */
const MAX_SCALE = 2.2
/** Tall diagrams (top-down flows) stop growing at this height so they still fit on screen. */
const MAX_HEIGHT = 560
/** Below this the labels get too small to read: keep this size and let the box scroll sideways. */
const MIN_SCALE = 0.6

/**
 * Mermaid's own sizing (width 100% + max-width) collapses inside the centered box, which made
 * diagrams tiny. Size the SVG explicitly instead: as wide as the docs column allows, growing
 * small diagrams up to MAX_SCALE, capped in height, and never below MIN_SCALE.
 */
function fit() {
  const svg = container.value?.querySelector('svg')
  if (!svg || !natural || !container.value) return
  const available = container.value.clientWidth
  const scale = Math.max(MIN_SCALE, Math.min(available / natural.width, Math.max(1, MAX_HEIGHT / natural.height), MAX_SCALE))
  svg.style.maxWidth = 'none'
  svg.setAttribute('width', String(Math.round(natural.width * scale)))
  svg.setAttribute('height', String(Math.round(natural.height * scale)))
}

async function render() {
  if (!container.value) return
  try {
    const { default: mermaid } = await import('mermaid')
    await document.fonts.load('16px "Recursive Variable"')
    mermaid.initialize({
      startOnLoad: false,
      look: 'neo',
      htmlLabels: false,
      flowchart: { htmlLabels: false, curve: 'basis', padding: 16 },
      fontFamily: '"Recursive Variable", ui-monospace, Menlo, Consolas, monospace',
      themeVariables: { fontFamily: '"Recursive Variable", ui-monospace, Menlo, Consolas, monospace' },
      theme: colorMode.value === 'dark' ? 'neo-dark' : 'neo',
      securityLevel: 'strict'
    })
    const { svg } = await mermaid.render(`docs-mermaid-${counter++}-${Date.now()}`, props.code)
    container.value.innerHTML = svg
    const viewBox = container.value.querySelector('svg')?.viewBox.baseVal
    natural = viewBox && viewBox.width ? { width: viewBox.width, height: viewBox.height } : null
    fit()
    failed.value = false
  } catch {
    failed.value = true
  }
}

onMounted(() => {
  render()
  if (container.value) {
    observer = new ResizeObserver(fit)
    observer.observe(container.value)
  }
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => colorMode.value, render)
</script>

<template>
  <div class="my-4 overflow-x-auto rounded-xl border border-default p-4">
    <pre
      v-if="failed"
      class="text-sm"
    ><code>{{ code }}</code></pre>
    <div
      v-else
      ref="container"
      class="flex w-full min-w-0 justify-center-safe [&>svg]:shrink-0"
    />
  </div>
</template>
