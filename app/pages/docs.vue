<script setup lang="ts">
const route = useRoute()
const flat = docsNav.flatMap(g => g.items)
const current = computed(() => flat.find(i => i.to === route.path))
const index = computed(() => flat.findIndex(i => i.to === route.path))
const prev = computed(() => (index.value > 0 ? flat[index.value - 1] : undefined))
const next = computed(() => (index.value >= 0 ? flat[index.value + 1] : undefined))

// "On this page": built from the rendered h2s, which also get the ids the search results link to.
const content = useTemplateRef<HTMLElement>('content')
const headings = ref<{ id: string, text: string }[]>([])

function indexHeadings() {
  headings.value = [...(content.value?.querySelectorAll('h2') ?? [])].map((el) => {
    const text = el.textContent?.trim() ?? ''
    el.id ||= slugify(text)
    el.style.scrollMarginTop = 'calc(var(--ui-header-height) + 1rem)'
    return { id: el.id, text }
  })
  if (route.hash) document.getElementById(route.hash.slice(1))?.scrollIntoView()
}

const nuxtApp = useNuxtApp()
onMounted(indexHeadings)
nuxtApp.hook('page:finish', () => nextTick(indexHeadings))
watch(() => route.hash, () => nextTick(indexHeadings))

useSeoMeta({ title: () => `${current.value?.label ?? 'Documentação'} · ClickLocal` })
</script>

<template>
  <div class="mx-auto flex w-full max-w-7xl gap-10 px-4 py-8 sm:px-8">
    <aside class="sticky top-20 hidden h-fit w-60 shrink-0 lg:block">
      <div
        v-for="group in docsNav"
        :key="group.title"
        class="mb-6"
      >
        <p class="mb-2 px-2 text-xs font-bold uppercase tracking-wider text-muted">
          {{ group.title }}
        </p>
        <UNavigationMenu
          orientation="vertical"
          :items="group.items.map(i => ({ label: i.label, to: i.to, icon: i.icon, exact: true }))"
        />
      </div>
    </aside>

    <div class="min-w-0 flex-1">
      <DocsSearch class="mb-6 max-w-3xl" />

      <div class="mb-6 lg:hidden">
        <USelectMenu
          :model-value="route.path"
          :items="flat.map(i => ({ label: i.label, value: i.to }))"
          value-key="value"
          class="w-full"
          @update:model-value="navigateTo($event as string)"
        />
      </div>

      <nav
        v-if="headings.length > 1"
        aria-label="Nesta página"
        class="mb-6 max-w-3xl rounded-xl border border-default px-4 py-3"
      >
        <p class="mb-1 text-xs font-bold uppercase tracking-wider text-muted">
          Nesta página
        </p>
        <ul class="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <li
            v-for="heading in headings"
            :key="heading.id"
          >
            <NuxtLink
              :to="{ hash: `#${heading.id}` }"
              class="text-muted hover:text-default"
            >
              {{ heading.text }}
            </NuxtLink>
          </li>
        </ul>
      </nav>

      <div ref="content">
        <DocsProse class="max-w-3xl">
          <NuxtPage />
        </DocsProse>
      </div>

      <nav class="mt-12 flex max-w-3xl items-center justify-between gap-4 border-t border-default pt-6">
        <UButton
          v-if="prev"
          :to="prev.to"
          icon="i-lucide-arrow-left"
          color="neutral"
          variant="outline"
        >
          {{ prev.label }}
        </UButton>
        <span v-else />
        <UButton
          v-if="next"
          :to="next.to"
          trailing-icon="i-lucide-arrow-right"
          color="neutral"
          variant="outline"
        >
          {{ next.label }}
        </UButton>
      </nav>
    </div>
  </div>
</template>
