<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { brandSidebarClasses } from '../utils/sidebarBrand'

const route = useRoute()
const session = await useSession()
const { scope, organization: activeOrganization } = await useActiveScope()
const scopeModules = await useScopeModules()
const { isEnabled: isModuleEnabled, canUseAtActiveScope } = scopeModules

const { logoUrl, remembered: brandRemembered, ready: brandReady } = useBrands(session, scope)
// Erster Besuch auf diesem Geraet: der neutrale Platzhalter bleibt stehen, bis die Marke da ist.
if (!brandRemembered) await brandReady

const activeDepartment = computed(() =>
  activeOrganization.value?.departments.find((item) => item.id === scope.value?.departmentId),
)
const activeTeamRoles = computed(
  () => activeDepartment.value?.teams.find((item) => item.id === scope.value?.teamId)?.roles ?? [],
)
const topRoleLabel = computed(() => {
  const role = activeOrganization.value?.organizationRoles[0] ?? activeDepartment.value?.roles[0] ?? activeTeamRoles.value[0]
  return role ? (roleLabels[role] ?? role) : ''
})

const { navigation, moduleGroups, organizationNavigation, moduleManagementGroups } = useShellNavigation(scope, scopeModules)
</script>

<template>
  <AppShell
    surface-class="bg-brand text-on-brand"
    text-class="text-on-brand"
    :surface-known="brandRemembered"
    :content-class="route.path === '/bildstil' ? 'max-w-[1800px] lg:px-6' : 'max-w-[1280px]'"
  >
    <template #sidebar>
      <SidebarScopeSwitcher
        v-if="activeOrganization"
        v-model:scope="scope"
        :logo-url="logoUrl"
        :organizations="session?.scopes ?? []"
        :organization="activeOrganization"
        :classes="brandSidebarClasses"
      />

      <NuxtLink
        v-if="isModuleEnabled('social_media') && canUseAtActiveScope('post.create')"
        to="/erstellen"
        class="focus-ring mb-6 flex items-center justify-center gap-2 rounded-xl bg-brand-accent px-4 py-3 text-sm font-bold text-on-brand-accent transition hover:-translate-y-0.5"
      >
        <Plus :size="17" stroke-width="2.5" /> Beitrag erstellen
      </NuxtLink>

      <SidebarNavSection :items="navigation" label="Hauptnavigation" :classes="brandSidebarClasses" />
      <SidebarNavSection
        v-for="group in moduleGroups"
        :key="group.key"
        :heading="group.label"
        :label="group.label"
        :items="group.navigation"
        :classes="brandSidebarClasses"
      />
      <SidebarNavSection
        v-if="organizationNavigation.length > 0"
        heading="Verein verwalten"
        label="Vereinsverwaltung"
        :items="organizationNavigation"
        :classes="brandSidebarClasses"
      />
      <SidebarNavSection
        v-for="group in moduleManagementGroups"
        :key="`manage-${group.key}`"
        :heading="`${group.label} verwalten`"
        :label="`${group.label} verwalten`"
        :items="group.managementNavigation"
        :classes="brandSidebarClasses"
      />

      <SidebarUserFooter
        :display-name="session?.displayName ?? ''"
        :role-label="topRoleLabel"
        :classes="brandSidebarClasses"
        show-profile-link
      />
    </template>
    <slot />
    <template #overlay><PageSaveFab /></template>
  </AppShell>
</template>
