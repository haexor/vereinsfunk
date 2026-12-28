/** Seiten, die der Vereinsleitung im Bereich Verein vorbehalten sind (Plan 062, PR 5). */
export async function useClubAdmin() {
  const api = useApiClient()
  const { organizationId, level, organizationTimezone } = await useActiveScope()
  const canManage = computed(() => level.value === 'organization' && useCan('organization.manage', { organizationId: organizationId.value ?? '' }))
  // Null, solange nichts geladen werden darf; ein Wechsel zurueck laedt fuer den Verein neu.
  const clubId = computed(() => (canManage.value ? organizationId.value : null))
  return { api, organizationId, organizationTimezone, canManage, clubId }
}
