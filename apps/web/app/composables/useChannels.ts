import { effectScope, type Ref } from 'vue'
import { z } from 'zod'
import { ApiRequestError } from '../utils/apiClient'
import { isNativeApp, openInBrowser } from '../utils/nativeApp'
import { optionalNumber } from '../utils/numberInput'
import { oauthErrorMessage } from '../utils/oauthError'
import type { ActiveScope } from './useScope'
import {
  ChannelPolicySchema,
  ClaimedOAuthConnectionSchema,
  MemberSchema,
  OAuthPendingConnectionSchema,
  SocialConnectionSchema,
  UuidSchema,
  type ChannelOwnerScope,
  type SocialConnection,
  type SocialPlatform,
} from '@vereinsfunk/contracts'

const DepartmentRowSchema = z.object({ id: z.string(), name: z.string() })
// Das Ziel landet ungeprueft in window.location.href -- nur https, sonst liefe etwa eine
// javascript:-URL im Kontext der App.
const AuthorizationUrlSchema = z.object({ authorizationUrl: z.url({ protocol: /^https$/ }) })

export async function useChannels() {
  const api = useApiClient()
  const route = useRoute()
  const awaiting = useState<{ organizationId: string } | null>('channel-code', () => null)
  // Watcher und der Latest-wins-Schutz muessen mit der Seite enden. Der Effekt-Scope der Komponente
  // ist aber nur bis zum ersten await aktiv -- danach angelegte Watcher hingen an keinem Scope und
  // luden nach dem Verlassen der Seite bei jedem Vereinswechsel weiter. Der Kind-Scope entsteht
  // deshalb synchron und nimmt den gesamten Zustand auf.
  const lifetime = effectScope()
  const scope = await useScope()
  // Endete die Seite schon waehrend des await, ist auch der Kind-Scope gestoppt; der Zustand
  // entsteht dann in einem sofort beendeten Scope, damit kein Watcher weiterlaeuft.
  const owner = lifetime.active ? lifetime : effectScope(true)
  const { ready, loadPending, ...channelsState } = owner.run(() => createChannelsState(api, route, scope, awaiting))!
  if (owner !== lifetime) owner.stop()
  await ready
  await loadPending()
  return channelsState
}

function createChannelsState(api: ReturnType<typeof useApiClient>, route: ReturnType<typeof useRoute>, scope: Ref<ActiveScope | null>, awaiting: Ref<{ organizationId: string } | null>) {
  const organizationId = computed(() => scope.value?.organizationId ?? null)

  const loading = ref(true)
  const errorMessage = ref('')
  const actionError = ref('')
  const channels = ref<SocialConnection[]>([])
  const departments = ref<z.infer<typeof DepartmentRowSchema>[]>([])
  const channelPolicy = ref<z.infer<typeof ChannelPolicySchema> | null>(null)
  const members = ref<z.infer<typeof MemberSchema>[]>([])
  const busyChannelId = ref<string | null>(null)

  const oauthError = computed(() => oauthErrorMessage(route.query.oauthError))

  // Latest-wins: ein Vereinswechsel A -> B laedt neu, und eine spaete Antwort fuer A darf weder
  // A's Kanaele unter B zeigen noch B's Ladezustand vorzeitig beenden.
  const { reload: load, ready } = useScopedLoad(() => organizationId.value, async (requestedOrganizationId, isLatest) => {
    if (!requestedOrganizationId) { loading.value = false; return }
    loading.value = true
    errorMessage.value = ''
    try {
      const [channelsResponse, departmentsResult, policyResponse, membersResponse] = await Promise.all([
        api.request(`/v1/organizations/${requestedOrganizationId}/channels`, {}, SocialConnectionSchema.array()),
        useSupabaseClient().from('departments').select('id, name').eq('organization_id', requestedOrganizationId).is('archived_at', null).order('name'),
        api.request(`/v1/organizations/${requestedOrganizationId}/channel-policy`, {}, ChannelPolicySchema),
        api.request(`/v1/organizations/${requestedOrganizationId}/members`, {}, MemberSchema.array()),
      ])
      if (!isLatest()) return
      const parsedDepartments = DepartmentRowSchema.array().safeParse(departmentsResult.data)
      if (departmentsResult.error || !parsedDepartments.success) {
        errorMessage.value = 'Die Kanäle konnten nicht geladen werden.'
        return
      }
      channels.value = channelsResponse
      departments.value = parsedDepartments.data
      channelPolicy.value = policyResponse
      members.value = membersResponse
    } catch {
      if (isLatest()) errorMessage.value = 'Die Kanäle konnten nicht geladen werden.'
    } finally {
      if (isLatest()) loading.value = false
    }
  })

  let claimGeneration = 0

  function departmentName(departmentId: string | null): string {
    if (!departmentId) return 'Verein'
    return departments.value.find((department) => department.id === departmentId)?.name ?? departmentId
  }

  const canManageOrganizationChannels = computed(() => useCan('social_account.manage', { organizationId: organizationId.value ?? '' }))
  function canManageChannel(channel: SocialConnection): boolean {
    return useCan('social_account.manage', {
      organizationId: organizationId.value ?? '',
      ...(channel.ownerScope === 'department' && channel.ownerDepartmentId ? { departmentId: channel.ownerDepartmentId } : {}),
    })
  }

  const connecting = ref<SocialPlatform | null>(null)
  async function connect(platform: SocialPlatform, ownerScope: ChannelOwnerScope, ownerDepartmentId: string | null) {
    const requestedOrganizationId = organizationId.value
    if (!requestedOrganizationId) return
    connecting.value = platform
    actionError.value = ''
    try {
      const response = await api.request(`/v1/channels/connect/${platform}/start`, {
        query: { organizationId: requestedOrganizationId, ownerScope, ownerDepartmentId, ...(isNativeApp() && { client: 'app' }) },
      }, AuthorizationUrlSchema)
      if (organizationId.value !== requestedOrganizationId) return
      if (!isNativeApp()) {
        window.location.href = response.authorizationUrl
        return
      }
      // specs/011: Die Zustimmung laeuft im Browser des Geraets, zurueck kommt nur ein Code.
      await openInBrowser(response.authorizationUrl)
      if (organizationId.value === requestedOrganizationId) isAwaitingCode.value = true
      connecting.value = null
    } catch {
      if (organizationId.value === requestedOrganizationId) {
        actionError.value = 'Die Verbindung konnte nicht gestartet werden.'
        connecting.value = null
      }
    }
  }

  // Gesetzt, solange die App auf den Code aus dem Browser wartet.
  // Ueber Seitenwechsel hinweg bleibt die Eingabe sichtbar; der Server prueft die Code-Frist.
  const isAwaitingCode = computed({
    get: () => awaiting.value !== null && awaiting.value.organizationId === organizationId.value,
    set: (value: boolean) => { awaiting.value = value && organizationId.value ? { organizationId: organizationId.value } : null },
  })
  const returnCode = ref('')
  const claiming = ref(false)
  async function claimConnection() {
    const requestedOrganizationId = organizationId.value
    if (!requestedOrganizationId) return
    const generation = ++claimGeneration
    claiming.value = true
    actionError.value = ''
    try {
      const code = returnCode.value.replace(/\s/g, '')
      const { id } = await api.request('/v1/oauth-pending/claim', { method: 'POST', body: { organizationId: requestedOrganizationId, code } }, ClaimedOAuthConnectionSchema)
      if (generation !== claimGeneration || organizationId.value !== requestedOrganizationId) return
      isAwaitingCode.value = false
      returnCode.value = ''
      await navigateTo({ path: '/kanaele', query: { pending: id } })
      await loadPending()
    } catch (error) {
      if (generation !== claimGeneration || organizationId.value !== requestedOrganizationId) return
      actionError.value = error instanceof ApiRequestError && error.statusCode === 429
        ? 'Das waren zu viele Versuche. Warte ein paar Minuten und starte die Verbindung neu.'
        : 'Der Code ist falsch oder abgelaufen. Prüfe die Ziffern oder starte die Verbindung neu.'
    } finally {
      if (generation === claimGeneration) claiming.value = false
    }
  }

  const connectDepartmentId = ref('')

  const websiteForm = reactive({ displayName: '', url: '', maxCharacters: '' })
  const creatingWebsite = ref(false)
  // Teilt sich connectDepartmentId mit den OAuth-Verbinden-Knoepfen oben (Plan 039, PR 2 Step 5):
  // ist eine Abteilung dort gewaehlt, entsteht auch der Website-Kanal in ihrem Besitz, sonst
  // vereinsweit -- dieselbe Auswahl, ein Kanal wie jeder andere.
  async function createWebsiteChannel() {
    if (!organizationId.value || !websiteForm.displayName.trim() || !websiteForm.url.trim()) return
    creatingWebsite.value = true
    actionError.value = ''
    try {
      const ownerScope: ChannelOwnerScope = connectDepartmentId.value ? 'department' : 'organization'
      const maxCharacters = optionalNumber(websiteForm.maxCharacters)
      await api.request('/v1/channels', {
        method: 'POST',
        body: {
          organizationId: organizationId.value,
          platform: 'website',
          displayName: websiteForm.displayName.trim(),
          websiteUrl: websiteForm.url.trim(),
          ownerScope,
          ownerDepartmentId: ownerScope === 'department' ? connectDepartmentId.value : null,
          ...(maxCharacters !== null ? { maxCharacters } : {}),
        },
      })
      websiteForm.displayName = ''
      websiteForm.url = ''
      websiteForm.maxCharacters = ''
      await load()
    } catch (error) {
      actionError.value = error instanceof ApiRequestError && error.code === 'website_url_already_connected'
        ? 'Diese Adresse ist bereits als Kanal verbunden.'
        : 'Der Kanal konnte nicht angelegt werden. Bitte Adresse prüfen.'
    } finally {
      creatingWebsite.value = false
    }
  }
  // Landet als Pfadsegment in der API-URL -- ohne UUID-Pruefung lenkte ein praeparierter Link mit
  // "../" den Aufruf samt Token auf eine andere Route.
  const pendingId = computed(() => {
    const parsed = UuidSchema.safeParse(route.query.pending)
    return parsed.success ? parsed.data : null
  })
  const pendingConnection = ref<z.infer<typeof OAuthPendingConnectionSchema> | null>(null)
  const pendingLoading = ref(false)
  const pendingSelecting = ref<string | null>(null)

  watch(organizationId, () => {
    actionError.value = ''
    connectDepartmentId.value = ''
    returnCode.value = ''
    claiming.value = false
    claimGeneration += 1
    connecting.value = null
  })

  async function loadPending() {
    if (!pendingId.value) return
    pendingLoading.value = true
    try {
      pendingConnection.value = await api.request(`/v1/oauth-pending/${pendingId.value}`, {}, OAuthPendingConnectionSchema)
    } catch {
      actionError.value = 'Die Auswahl ist nicht mehr verfügbar. Bitte die Verbindung erneut starten.'
    } finally {
      pendingLoading.value = false
    }
  }

  async function selectPendingAccount(externalAccountId: string) {
    if (!pendingId.value) return
    pendingSelecting.value = externalAccountId
    try {
      await api.request(`/v1/oauth-pending/${pendingId.value}/select`, { method: 'POST', body: { externalAccountId } })
      pendingConnection.value = null
      await navigateTo('/kanaele')
      await load()
    } catch {
      actionError.value = 'Der Kanal konnte nicht verbunden werden.'
    } finally {
      pendingSelecting.value = null
    }
  }

  async function verifyChannel(channel: SocialConnection) {
    busyChannelId.value = channel.id
    actionError.value = ''
    try {
      await api.request(`/v1/channels/${channel.id}/verify`, { method: 'POST' })
      await load()
    } catch {
      actionError.value = 'Die Prüfung ist fehlgeschlagen.'
    } finally {
      busyChannelId.value = null
    }
  }

  async function disconnectChannel(channel: SocialConnection) {
    if (!(await confirmAction({ title: `„${channel.displayName}“ trennen?`, description: 'Geplante Beiträge auf diesem Kanal können danach nicht mehr veröffentlicht werden.', action: 'Trennen' }))) return
    busyChannelId.value = channel.id
    actionError.value = ''
    try {
      await api.request(`/v1/channels/${channel.id}`, { method: 'DELETE' })
      await load()
    } catch {
      actionError.value = 'Der Kanal konnte nicht getrennt werden.'
    } finally {
      busyChannelId.value = null
    }
  }

  async function updateChannel(channel: SocialConnection, patch: Record<string, unknown>) {
    busyChannelId.value = channel.id
    actionError.value = ''
    try {
      await api.request(`/v1/channels/${channel.id}`, { method: 'PATCH', body: patch })
      await load()
    } catch {
      actionError.value = 'Die Änderung konnte nicht gespeichert werden.'
    } finally {
      busyChannelId.value = null
    }
  }

  // Nur fuer Website-Kanaele bedienbar (ChannelCard.vue): Instagram/Facebook bleiben von der
  // globalen Plattform-Vorgabe des Betreibers gesteuert (Entwurfsentscheidung 3, Plan 039).
  const maxCharactersDraft = reactive<Record<string, string>>({})
  watch(channels, (list) => {
    for (const channel of list) {
      if (maxCharactersDraft[channel.id] === undefined) maxCharactersDraft[channel.id] = channel.maxCharacters !== null ? String(channel.maxCharacters) : ''
    }
  }, { immediate: true })
  function saveMaxCharacters(channel: SocialConnection) {
    const value = optionalNumber(maxCharactersDraft[channel.id] ?? '')
    if (value === channel.maxCharacters) return
    if (value !== null && (!Number.isInteger(value) || value < 100 || value > 10_000)) return
    void updateChannel(channel, { maxCharacters: value })
  }

  const purposeDraft = reactive<Record<string, string>>({})
  watch(channels, (list) => {
    for (const channel of list) {
      if (purposeDraft[channel.id] === undefined) purposeDraft[channel.id] = channel.purpose ?? ''
    }
  }, { immediate: true })
  function savePurpose(channel: SocialConnection) {
    const value = (purposeDraft[channel.id] ?? '').trim()
    if (value === (channel.purpose ?? '')) return
    void updateChannel(channel, { purpose: value.length > 0 ? value : null })
  }

  const editorialImprintUrlDraft = reactive<Record<string, string>>({})
  const editorialPrivacyUrlDraft = reactive<Record<string, string>>({})
  const editorialResponsibleProfileIdDraft = reactive<Record<string, string>>({})
  const editorialResponsibleNoteDraft = reactive<Record<string, string>>({})
  watch(channels, (list) => {
    for (const channel of list) {
      if (editorialImprintUrlDraft[channel.id] === undefined) editorialImprintUrlDraft[channel.id] = channel.imprintUrl ?? ''
      if (editorialPrivacyUrlDraft[channel.id] === undefined) editorialPrivacyUrlDraft[channel.id] = channel.privacyUrl ?? ''
      if (editorialResponsibleProfileIdDraft[channel.id] === undefined) editorialResponsibleProfileIdDraft[channel.id] = channel.editorialResponsibleProfileId ?? ''
      if (editorialResponsibleNoteDraft[channel.id] === undefined) editorialResponsibleNoteDraft[channel.id] = channel.editorialResponsibleNote ?? ''
    }
  }, { immediate: true })
  const editorialSavingId = ref<string | null>(null)
  const editorialErrorByChannel = reactive<Record<string, string>>({})
  async function saveEditorialFields(channel: SocialConnection) {
    editorialSavingId.value = channel.id
    editorialErrorByChannel[channel.id] = ''
    try {
      await api.request(`/v1/channels/${channel.id}`, {
        method: 'PATCH',
        body: {
          imprintUrl: (editorialImprintUrlDraft[channel.id] ?? '').trim() || null,
          privacyUrl: (editorialPrivacyUrlDraft[channel.id] ?? '').trim() || null,
          editorialResponsibleProfileId: editorialResponsibleProfileIdDraft[channel.id] || null,
          editorialResponsibleNote: (editorialResponsibleNoteDraft[channel.id] ?? '').trim() || null,
        },
      })
      await load()
    } catch (error) {
      editorialErrorByChannel[channel.id] = error instanceof ApiRequestError && error.code === 'editorial_responsible_not_a_member'
        ? 'Diese Person ist kein Mitglied dieses Vereins.'
        : 'Die presserechtlichen Angaben konnten nicht gespeichert werden.'
    } finally {
      editorialSavingId.value = null
    }
  }

  const scopeBusyKey = ref<string | null>(null)
  function scopeAssignment(channel: SocialConnection, departmentId: string) {
    return channel.scopes.find((entry) => entry.scope === 'department' && entry.scopeId === departmentId)
  }
  function organizationScopeAssignment(channel: SocialConnection) {
    return channel.scopes.find((entry) => entry.scope === 'organization')
  }
  async function toggleDepartmentScope(channel: SocialConnection, departmentId: string) {
    const key = `${channel.id}:${departmentId}`
    scopeBusyKey.value = key
    actionError.value = ''
    try {
      const existing = scopeAssignment(channel, departmentId)
      if (existing) await api.request(`/v1/channel-scopes/${existing.id}`, { method: 'DELETE' })
      else await api.request(`/v1/channels/${channel.id}/scopes`, { method: 'POST', body: { scope: 'department', scopeId: departmentId, canSchedule: true } })
      await load()
    } catch {
      actionError.value = 'Die Freigabe konnte nicht geändert werden.'
    } finally {
      scopeBusyKey.value = null
    }
  }
  async function toggleOrganizationScope(channel: SocialConnection) {
    const key = `${channel.id}:organization`
    scopeBusyKey.value = key
    actionError.value = ''
    try {
      const existing = organizationScopeAssignment(channel)
      if (existing) await api.request(`/v1/channel-scopes/${existing.id}`, { method: 'DELETE' })
      else if (organizationId.value) await api.request(`/v1/channels/${channel.id}/scopes`, { method: 'POST', body: { scope: 'organization', scopeId: organizationId.value, canSchedule: true } })
      await load()
    } catch {
      actionError.value = 'Die Freigabe konnte nicht geändert werden.'
    } finally {
      scopeBusyKey.value = null
    }
  }

  const policyUpdating = ref<string | null>(null)
  async function updateChannelPolicy(flag: 'allow_department_owned_channels' | 'require_channel_responsible', value: boolean) {
    if (!organizationId.value) return
    policyUpdating.value = flag
    actionError.value = ''
    try {
      await api.request('/v1/policy-settings', { method: 'PUT', body: { scope: 'organization', scopeId: organizationId.value, flag, value } })
      await load()
    } catch {
      actionError.value = 'Die Richtlinie konnte nicht geändert werden.'
    } finally {
      policyUpdating.value = null
    }
  }

  const assignmentChannels = computed(() => channels.value.filter((channel) => channel.status !== 'disconnected'))

  return {
    actionError, assignmentChannels, busyChannelId, canManageChannel, canManageOrganizationChannels, claimConnection, claiming,
    channelPolicy, channels, connect, connectDepartmentId, connecting, creatingWebsite, createWebsiteChannel, departmentName, departments,
    editorialErrorByChannel, editorialImprintUrlDraft, editorialPrivacyUrlDraft, editorialResponsibleNoteDraft,
    editorialResponsibleProfileIdDraft, editorialSavingId, errorMessage, isAwaitingCode, loading, maxCharactersDraft, members, oauthError,
    organizationId, pendingConnection, pendingId, pendingLoading, pendingSelecting, policyUpdating,
    purposeDraft, returnCode, saveEditorialFields, saveMaxCharacters, savePurpose, scopeAssignment, scopeBusyKey, selectPendingAccount,
    toggleDepartmentScope, toggleOrganizationScope, updateChannelPolicy, verifyChannel, disconnectChannel,
    organizationScopeAssignment, websiteForm,
    loadPending, ready,
  }
}
