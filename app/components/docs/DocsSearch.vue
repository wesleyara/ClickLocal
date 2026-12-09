<script setup lang="ts">
import skill from '~~/skills/clicklocal-task/SKILL.md?raw'

// The index is built from the pages' own source, so it never drifts from what they show.
const sources = import.meta.glob<string>('../../pages/docs/*.vue', { query: '?raw', import: 'default', eager: true })

const pages = docsNav.flatMap(g => g.items)
const sections = pages.flatMap((item) => {
  const file = item.to === '/docs' ? 'index' : item.to.slice('/docs/'.length)
  const found = sectionsFromPage(sources[`../../pages/docs/${file}.vue`] ?? '', item.to, item.label)
  // content that comes from data rather than from the page's template
  const extra = (heading: string, text: string) => ({ to: item.to, page: item.label, heading, text })
  if (file === 'mcp-tools') {
    found.push(...mcpToolGroups.flatMap(g => g.tools.map(t => extra(t.name, `${t.description} ${t.params}`))))
  }
  if (file === 'mcp-skill') found.push(extra('SKILL.md', skill))
  if (file === 'atalhos') {
    found.push(...shortcutGroups.map(g => extra(g.title, g.shortcuts.map(s => s.action).join('. '))))
  }
  return found
})

const query = ref('')
const results = computed(() => searchDocs(sections, query.value))
const active = ref(0)
watch(query, () => {
  active.value = 0
})

function go(to?: string) {
  if (!to) return
  query.value = ''
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  navigateTo(to)
}

function move(step: number) {
  const count = results.value.length
  if (count) active.value = (active.value + step + count) % count
}
</script>

<template>
  <div class="relative">
    <UInput
      v-model="query"
      icon="i-lucide-search"
      placeholder="Buscar na documentação"
      aria-label="Buscar na documentação"
      class="w-full"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter="go(results[active]?.to)"
      @keydown.esc="query = ''"
    />
    <div
      v-if="query.trim()"
      class="absolute inset-x-0 top-full z-20 mt-1 max-h-[60vh] overflow-y-auto rounded-lg border border-default bg-default p-1 shadow-lg"
    >
      <p
        v-if="!results.length"
        class="px-3 py-2 text-sm text-muted"
      >
        Nada encontrado.
      </p>
      <button
        v-for="(result, i) in results"
        :key="`${result.to}-${result.heading}`"
        type="button"
        class="block w-full rounded-md px-3 py-2 text-left"
        :class="i === active ? 'bg-elevated' : 'hover:bg-elevated'"
        @mouseenter="active = i"
        @click="go(result.to)"
      >
        <span class="block text-sm font-semibold">
          {{ result.page }}<template v-if="result.heading"> › {{ result.heading }}</template>
        </span>
        <span class="block truncate text-xs text-muted">{{ result.snippet }}</span>
      </button>
    </div>
  </div>
</template>
