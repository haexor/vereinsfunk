<script setup lang="ts">
import { ShieldCheck } from '@lucide/vue'
import type { ShellArea } from '../modules/areas'

const route = useRoute()
const session = await useSession()

const pages = [
  { label: 'Übersicht', to: '/plattform-admin' },
  { label: 'Admins', to: '/plattform-admin/admins' },
  { label: 'Tarife', to: '/plattform-admin/tarife' },
  { label: 'Einstellungen', to: '/plattform-admin/einstellungen' },
  { label: 'LLM-Provider', to: '/plattform-admin/llm' },
  { label: 'Vision-Vergleich', to: '/plattform-admin/vision-vergleich' },
  { label: 'Personas', to: '/plattform-admin/personas' },
]
const area: ShellArea = {
  key: 'plattform',
  label: 'Plattform',
  icon: ShieldCheck,
  to: '/plattform-admin',
  menu: pages.map((page) => ({ ...page, pages: [page] })),
}
// Die Vereinsseiten (/plattform-admin/vereine/...) gehoeren zur Uebersicht.
const activeItem = computed(() => (pages.find((page) => page.to === route.path) ?? pages[0]!).label)
</script>

<template>
  <AppShell surface-class="lg:bg-forest lg:text-white" :areas="[area]" :active-area="area" :active-item="activeItem">
    <template #topbar>
      <AppLogo text-class="text-ink" />
      <UserMenu :display-name="session?.displayName ?? ''" role-label="Plattform-Administration" />
    </template>
    <slot />
  </AppShell>
</template>
