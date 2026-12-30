<script setup lang="ts">
import { roleOf } from '@vereinsfunk/authorization'
const route = useRoute()
const session = await useSession()
const { scope, organization: activeOrganization } = await useActiveScope()
const scopeModules = await useScopeModules()

const { logoUrl, remembered: brandRemembered, ready: brandReady } = useBrands(session, scope)
// Erster Besuch auf diesem Geraet: der neutrale Platzhalter bleibt stehen, bis die Marke da ist.
if (!brandRemembered) await brandReady

const activeDepartment = computed(() =>
  activeOrganization.value?.departments.find((item) => item.id === scope.value?.departmentId),
)
const activeTeamRoles = computed(
  () => activeDepartment.value?.teams.find((item) => item.id === scope.value?.teamId)?.roles ?? [],
)
const activeGroupName = computed(() =>
  activeDepartment.value?.teams.find((item) => item.id === scope.value?.teamId)?.name
    ?? activeDepartment.value?.name
    ?? activeOrganization.value?.organizationName
    ?? '',
)
const topRoleLabel = computed(() => {
  const grant = activeOrganization.value?.organizationRoles[0] ?? activeDepartment.value?.roles[0] ?? activeTeamRoles.value[0]
  return grant ? (roleLabels[roleOf(grant)] ?? roleOf(grant)) : ''
})

const { areas, activeArea, activeItem } = useShellNavigation(scope, scopeModules)
</script>

<template>
  <AppShell
    surface-class="lg:bg-brand lg:text-on-brand"
    :surface-known="brandRemembered"
    :content-class="route.path === '/bildstil' ? 'max-w-[1800px]' : 'max-w-[1280px]'"
    :areas="areas"
    :active-area="activeArea"
    :active-item="activeItem?.label ?? null"
  >
    <template #logo><GroupLogo :name="activeGroupName" :logo-url="logoUrl" /></template>
    <template #topbar>
      <div class="flex min-w-0 items-center gap-1">
        <GroupLogo class="lg:hidden" :name="activeGroupName" :logo-url="logoUrl" />
        <ScopeSwitcher
          v-if="activeOrganization"
          v-model:scope="scope"
          :organizations="session?.scopes ?? []"
          :organization="activeOrganization"
        />
      </div>
      <UserMenu :display-name="session?.displayName ?? ''" :role-label="topRoleLabel" show-profile-link />
    </template>
    <slot />
    <template #overlay><PageSaveFab /></template>
  </AppShell>
</template>
