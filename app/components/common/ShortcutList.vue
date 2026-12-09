<template>
  <template
    v-for="group in shortcutGroups"
    :key="group.title"
  >
    <h2 class="mt-4 first:mt-0 mb-2 font-bold">
      {{ group.title }}
    </h2>
    <div class="table-wrap">
      <table class="w-full text-sm">
        <tbody>
          <tr
            v-for="shortcut in group.shortcuts"
            :key="shortcut.action"
          >
            <td class="py-1 pr-4 w-44 whitespace-nowrap">
              <span class="inline-flex gap-1">
                <UKbd
                  v-for="key in shortcut.keys"
                  :key="key"
                  :value="key"
                />
              </span>
            </td>
            <td class="py-1">
              {{ shortcut.action }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </template>
</template>
