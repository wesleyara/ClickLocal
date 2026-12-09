<script setup lang="ts">
useHead({
  meta: [
    { name: 'viewport', content: 'width=device-width, initial-scale=1' }
  ],
  htmlAttrs: {
    lang: 'pt-BR'
  }
})

const route = useRoute()

// Away from a board (reports, settings, docs, a card page) the header offers a way back to it.
const lastBoard = useLastBoard()
const backToBoard = computed(() => {
  const board = lastBoard.value
  if (!board || route.path === `/boards/${board.id}`) return null
  return board
})

const settingsItems = [[
  { label: 'Geral', icon: 'i-lucide-settings-2', to: '/settings/geral' },
  { label: 'Azure DevOps', icon: 'i-lucide-plug-zap', to: '/settings/azure-devops' },
  { label: 'Anexos', icon: 'i-lucide-paperclip', to: '/settings/anexos' },
  { label: 'Backup', icon: 'i-lucide-database-backup', to: '/settings/backup' },
  { label: 'Lixeira', icon: 'i-lucide-trash-2', to: '/settings/lixeira' }
]]

const docsItems = docsNav.map(group => [
  { type: 'label' as const, label: group.title },
  ...group.items.map(i => ({ label: i.label, icon: i.icon, to: i.to }))
])

useSeoMeta({
  title: 'ClickLocal',
  description: 'Board local de tasks, sem nuvem e sem autenticação.'
})
</script>

<template>
  <UApp>
    <UHeader
      :toggle="false"
      :ui="{ container: 'max-w-none w-full px-4 sm:px-8' }"
    >
      <template #left>
        <NuxtLink
          to="/"
          class="flex items-center gap-2 focus-visible:outline-3 outline-primary/25 rounded-md p-1 -ms-1"
        >
          <div class="w-7 h-7 rounded-lg bg-primary flex items-center justify-center">
            <UIcon
              name="i-lucide-layout-dashboard"
              class="size-4 text-white"
            />
          </div>
          <span class="font-extrabold text-[15px] tracking-tight">ClickLocal</span>
        </NuxtLink>
      </template>

      <template #right>
        <UTooltip
          v-if="backToBoard"
          :text="`Voltar para ${backToBoard.name}`"
        >
          <UButton
            :to="backToBoard.path"
            icon="i-lucide-arrow-left"
            color="primary"
            variant="soft"
            size="sm"
            class="whitespace-nowrap max-w-56"
            :aria-label="`Voltar para o board ${backToBoard.name}`"
          >
            <span class="hidden md:inline truncate">{{ backToBoard.name }}</span>
          </UButton>
        </UTooltip>
        <BoardSwitcher />
        <UButton
          to="/reports"
          icon="i-lucide-chart-column"
          color="neutral"
          :variant="route.path.startsWith('/reports') ? 'soft' : 'ghost'"
          size="sm"
          class="whitespace-nowrap"
        >
          <span class="hidden md:inline">Relatórios</span>
        </UButton>

        <UDropdownMenu
          :items="settingsItems"
          :content="{ align: 'end' }"
          :ui="{ content: 'min-w-52' }"
        >
          <UButton
            icon="i-lucide-settings"
            trailing-icon="i-lucide-chevron-down"
            color="neutral"
            :variant="route.path.startsWith('/settings') ? 'soft' : 'ghost'"
            size="sm"
            class="whitespace-nowrap"
          >
            <span class="hidden md:inline">Configurações</span>
          </UButton>
        </UDropdownMenu>

        <UDropdownMenu
          :items="docsItems"
          :content="{ align: 'end' }"
          :ui="{ content: 'min-w-60 max-h-[70vh]' }"
        >
          <UButton
            icon="i-lucide-book-open"
            trailing-icon="i-lucide-chevron-down"
            color="neutral"
            :variant="route.path.startsWith('/docs') ? 'soft' : 'ghost'"
            size="sm"
            class="whitespace-nowrap"
          >
            <span class="hidden md:inline">Docs</span>
          </UButton>
        </UDropdownMenu>

        <USeparator
          orientation="vertical"
          class="h-5 mx-1 hidden sm:block"
        />
        <UColorModeButton />
      </template>
    </UHeader>

    <UMain>
      <NuxtPage />
    </UMain>

    <ConfirmDialog />
    <ShortcutsDialog />
  </UApp>
</template>
