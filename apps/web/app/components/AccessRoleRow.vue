<script setup lang="ts">
import { adminPermissions, grantedPermissions, isAdjusted } from '@vereinsfunk/authorization'
import { MemberReviewTrustSchema, MemberRoleEntrySchema, type PersonAccess } from '@vereinsfunk/contracts'
import { adminMark } from '../composables/permissionLabels'
import { roleDescriptions, roleLabels } from '../composables/roleLabels'
import { ApiRequestError } from '../utils/apiClient'
import { endOfDayIso, localDateKey } from '../utils/memberDates'
import { accessErrorMessage, expiryText, isExpired, trustChanged, trustValues } from '../utils/personAccess'

// trust: nur an der ersten Aufgabe einer Gruppe, denn es gilt fuer die Gruppe und nicht fuer die Aufgabe.
const props = defineProps<{
  entry: PersonAccess['roles'][number]
  trust: PersonAccess['trust'][number] | null
  accountId: string
  place: string
  timezone: string
}>()
const emit = defineEmits<{ changed: [] }>()
const api = useApiClient()

const editing = ref(false)
const busy = ref(false)
const errorMessage = ref('')
const roleDraft = ref<string>(props.entry.role)
const storedExpiry = computed(() => (props.entry.expiresAt ? localDateKey(new Date(props.entry.expiresAt), props.timezone) : ''))
const expiryDraft = ref('')
const trustDraft = ref(trustValues(null, props.timezone))

const canEdit = computed(() => props.entry.changeableTo.length > 0 || props.entry.canSetExpiry || props.trust !== null)
const detail = computed(() => [props.place, expiryText(props.entry.expiresAt, props.timezone)].filter(Boolean).join(' · '))
// specs/009: Admin und Abweichungen an der Aufgabe. Ob jemand aendern darf, sagt weiter die API.
const hasAdjustments = computed(() => isAdjusted(props.entry.added ?? [], props.entry.removed ?? []))
const isAdmin = computed(() => {
  const held = grantedPermissions({ role: props.entry.role, added: props.entry.added ?? [], removed: props.entry.removed ?? [] } as Parameters<typeof grantedPermissions>[0])
  return adminPermissions.every((permission) => held.has(permission))
})
// Eine abgelaufene Aufgabe gewaehrt nichts; Schalten haette keine Wirkung. Die Hinweise bleiben, denn ein
// neues Enddatum setzt Admin und Zusaetze wieder in Kraft.
const expired = computed(() => props.entry.expiresAt !== null && isExpired(props.entry.expiresAt))
const marks = computed(() => [adminMark(roleLabels[props.entry.role]!, props.entry.scope, isAdmin.value), hasAdjustments.value ? 'angepasst' : ''].filter(Boolean).join(' · '))
const hasOwnTrust = computed(() => !trustDraft.value.submitAllowed || trustDraft.value.reviewRequirement !== 'inherit')
const REVIEW_OPTIONS = [
  { value: 'inherit', label: 'Wie in der Gruppe üblich' }, { value: 'always', label: 'Immer prüfen' }, { value: 'waived', label: 'Ohne Prüfung' },
] as const
const inputClass = 'focus-ring min-h-11 w-full rounded-xl border border-input bg-card px-3 text-sm'

function edit() {
  roleDraft.value = props.entry.role
  expiryDraft.value = storedExpiry.value
  trustDraft.value = trustValues(props.trust?.record ?? null, props.timezone)
  errorMessage.value = ''
  editing.value = true
}

async function run(fallback: string, action: () => Promise<void>) {
  busy.value = true
  errorMessage.value = ''
  try {
    await action()
    editing.value = false
  } catch (error) {
    errorMessage.value = accessErrorMessage(error instanceof ApiRequestError ? error.code : undefined, fallback)
  } finally {
    busy.value = false
  }
}
const endOfDay = (day: string) => (day ? endOfDayIso(day, props.timezone) : null)

async function save() {
  const losesAdjustments = roleDraft.value !== props.entry.role && (props.entry.added?.length || props.entry.removed?.length)
  if (losesAdjustments && !(await confirmAction({ title: 'Vorlage wechseln?', description: 'Die einzelnen Rechte dieser Aufgabe verfallen dabei, auch die Admin-Rolle, wenn sie einzeln vergeben ist.', action: 'Wechseln' }))) return
  const { scope, scopeId, membershipId } = props.entry
  // Hier festgehalten: Nach dem Neuladen eines Teils zeigt props schon den neuen Stand.
  const { trust } = props
  const steps: (() => Promise<unknown>)[] = []
  // Zuerst die Frist, denn eine Regel fuer Beitraege braucht eine Aufgabe, die gilt.
  if (expiryDraft.value !== storedExpiry.value) {
    steps.push(() => api.request(`/v1/memberships/${membershipId}/expiry`, { method: 'PATCH', query: { scope }, body: { expiresAt: endOfDay(expiryDraft.value) } }, MemberRoleEntrySchema))
  }
  if (trust && trustChanged(trust.record, trustDraft.value, props.timezone)) {
    const { submitAllowed, reviewRequirement, reason, expiry } = trustDraft.value
    // Ohne eigene Regel gibt es auch nichts zu begruenden oder zu befristen.
    steps.push(() => api.request('/v1/member-review-trust', {
      method: 'PUT',
      body: { scope, scopeId, userId: props.accountId, submitAllowed, reviewRequirement, reason: (hasOwnTrust.value && reason.trim()) || null, expiresAt: hasOwnTrust.value ? endOfDay(expiry) : null },
    }, MemberReviewTrustSchema))
  }
  // Zuletzt, denn ein Wechsel ersetzt die Zeile und uebernimmt dabei ihre Frist.
  if (roleDraft.value !== props.entry.role) {
    steps.push(() => api.request(`/v1/memberships/${membershipId}`, { method: 'PATCH', query: { scope }, body: { role: roleDraft.value } }, MemberRoleEntrySchema))
  }
  let isPartlySaved = false
  await run('Die Änderung konnte nicht gespeichert werden.', async () => {
    try {
      for (const step of steps) { await step(); isPartlySaved = true }
    } finally {
      if (isPartlySaved) emit('changed')
    }
  })
  if (isPartlySaved && errorMessage.value) errorMessage.value = `Nur ein Teil ist gespeichert. ${errorMessage.value}`
}

async function remove() {
  if (!(await confirmAction({ title: `${roleLabels[props.entry.role]} entziehen?`, description: `Die Aufgabe in ${props.place} endet sofort.`, action: 'Entziehen' }))) return
  await run('Die Aufgabe konnte nicht entzogen werden.', async () => {
    await api.request(`/v1/memberships/${props.entry.membershipId}`, { method: 'DELETE', query: { scope: props.entry.scope } })
    emit('changed')
  })
}
</script>

<template>
  <li class="py-4">
    <div class="flex flex-wrap items-center gap-3">
      <div class="min-w-0 flex-1 basis-56">
        <p class="text-sm font-semibold">{{ editing && entry.changeableTo.length ? place : roleLabels[entry.role] }}</p>
        <template v-if="!editing">
          <p class="mt-0.5 text-xs text-muted-foreground">{{ detail }}</p>
          <p v-if="marks" class="mt-0.5 text-xs font-semibold">{{ marks }}</p>
          <p class="mt-1 text-sm">{{ roleDescriptions[entry.role] }}</p>
        </template>
      </div>
      <div v-if="!editing" class="flex flex-wrap gap-2">
        <NuxtLink v-if="entry.canViewRights && !expired" :to="`/mitglieder/rechte/${entry.membershipId}?scope=${entry.scope}`" class="focus-ring inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold underline">Rechte</NuxtLink>
        <ShadcnButton v-if="canEdit" type="button" variant="outline" class="min-h-11" :disabled="busy" @click="edit">Ändern</ShadcnButton>
        <ShadcnButton v-if="entry.canRemove" type="button" variant="ghost" class="min-h-11" :disabled="busy" @click="remove">Entziehen</ShadcnButton>
      </div>
    </div>

    <form v-if="editing" class="mt-4" @submit.prevent="save">
      <fieldset :disabled="busy" class="grid gap-4 sm:grid-cols-2">
        <label v-if="entry.changeableTo.length"><span class="mb-1 block text-sm font-semibold">Aufgabe</span>
          <Select v-model="roleDraft">
            <SelectTrigger class="min-h-11"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem v-for="role in [entry.role, ...entry.changeableTo]" :key="role" :value="role">{{ roleLabels[role] }}</SelectItem></SelectContent>
          </Select>
        </label>
        <label v-if="entry.canSetExpiry"><span class="mb-1 block text-sm font-semibold">Endet am <span class="font-normal text-muted-foreground">freiwillig</span></span>
          <input v-model="expiryDraft" type="date" :class="inputClass" />
        </label>
        <template v-if="trust">
          <label><span class="mb-1 block text-sm font-semibold">Beiträge prüfen</span>
            <Select v-model="trustDraft.reviewRequirement">
              <SelectTrigger class="min-h-11"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem v-for="option in REVIEW_OPTIONS" :key="option.value" :value="option.value">{{ option.label }}</SelectItem></SelectContent>
            </Select>
            <span v-if="trustDraft.reviewRequirement === 'waived'" class="mt-1 block text-xs text-muted-foreground">Beiträge mit Minderjährigen werden trotzdem geprüft.</span>
          </label>
          <label class="flex min-h-11 items-center gap-2 self-end text-sm"><input v-model="trustDraft.submitAllowed" type="checkbox" class="focus-ring h-4 w-4 shrink-0 accent-primary" /> Darf Beiträge einreichen</label>
          <template v-if="hasOwnTrust">
            <label><span class="mb-1 block text-sm font-semibold">Begründung <span class="font-normal text-muted-foreground">freiwillig</span></span>
              <input v-model="trustDraft.reason" maxlength="500" autocomplete="off" :class="inputClass" />
            </label>
            <label><span class="mb-1 block text-sm font-semibold">Regel für Beiträge gilt bis <span class="font-normal text-muted-foreground">freiwillig</span></span>
              <input v-model="trustDraft.expiry" type="date" :class="inputClass" />
            </label>
          </template>
        </template>
      </fieldset>
      <div class="mt-4 flex flex-wrap gap-2">
        <ShadcnButton type="submit" class="min-h-11" :disabled="busy">{{ busy ? 'Wird gespeichert …' : 'Speichern' }}</ShadcnButton>
        <ShadcnButton type="button" variant="ghost" class="min-h-11" :disabled="busy" @click="editing = false; errorMessage = ''">Abbrechen</ShadcnButton>
      </div>
    </form>
    <p v-if="errorMessage" role="alert" class="mt-3 text-sm text-destructive">{{ errorMessage }}</p>
  </li>
</template>
