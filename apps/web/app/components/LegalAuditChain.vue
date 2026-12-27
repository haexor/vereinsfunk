<script setup lang="ts">
import {
  AuditChainVerificationSchema,
  SignAuditChainResponseSchema,
  type AuditChainVerification,
  type SignAuditChainResponse,
} from '@vereinsfunk/contracts'

const props = defineProps<{ organizationId: string | null }>()
const api = useApiClient()
const auditVerification = ref<AuditChainVerification | null>(null)
const auditSignResult = ref<SignAuditChainResponse | null>(null)
const auditVerifying = ref(false)
const auditSigning = ref(false)
const auditVerifyError = ref('')
const auditSignError = ref('')

function formatDateTime(value: string | null): string {
  return value ? new Date(value).toLocaleString('de-DE') : 'nicht angegeben'
}

// Pruef- und Signaturergebnisse gehoeren zu dem Verein, fuer den sie angefragt wurden. Ein
// Vereinswechsel verwirft sie samt laufender Anfragen, statt das Ergebnis von A unter B zu zeigen.
const organizationRuns = useLatestRequest()
let isCurrentOrganization = organizationRuns.begin()
watch(() => props.organizationId, () => {
  isCurrentOrganization = organizationRuns.begin()
  auditVerification.value = null
  auditSignResult.value = null
  auditVerifying.value = false
  auditSigning.value = false
  auditVerifyError.value = ''
  auditSignError.value = ''
})

async function verifyAuditChain() {
  if (!props.organizationId) return
  const isCurrent = isCurrentOrganization
  auditVerifying.value = true
  auditVerifyError.value = ''
  try {
    const verification = await api.request(`/v1/organizations/${props.organizationId}/audit-chain/verify`, {}, AuditChainVerificationSchema)
    if (isCurrent()) auditVerification.value = verification
  } catch {
    if (isCurrent()) auditVerifyError.value = 'Die Kette konnte nicht geprüft werden.'
  } finally {
    if (isCurrent()) auditVerifying.value = false
  }
}

async function signAuditChain() {
  if (!props.organizationId) return
  const isCurrent = isCurrentOrganization
  auditSigning.value = true
  auditSignError.value = ''
  try {
    const signResult = await api.request(`/v1/organizations/${props.organizationId}/audit-chain/sign`, { method: 'POST' }, SignAuditChainResponseSchema)
    if (!isCurrent()) return
    auditSignResult.value = signResult
    await verifyAuditChain()
  } catch {
    if (isCurrent()) auditSignError.value = 'Die Kette konnte nicht signiert werden.'
  } finally {
    if (isCurrent()) auditSigning.value = false
  }
}
</script>

<template>
  <section class="card p-6">
    <p class="text-sm text-muted-foreground">Änderungen an Rollen und Mitgliedschaften sind miteinander verkettet. Mit „Versiegeln“ lässt sich der heutige Stand später nachweisen.</p>
    <div class="mt-4 flex flex-wrap gap-2">
      <ShadcnButton class="min-h-11" :disabled="auditVerifying" @click="verifyAuditChain">{{ auditVerifying ? 'Wird geprüft …' : 'Jetzt prüfen' }}</ShadcnButton>
      <ShadcnButton variant="outline" class="min-h-11" :disabled="auditSigning" @click="signAuditChain">{{ auditSigning ? 'Wird versiegelt …' : 'Versiegeln' }}</ShadcnButton>
    </div>
    <p v-if="auditVerifyError" role="alert" class="mt-3 text-sm text-destructive">{{ auditVerifyError }}</p>
    <p v-if="auditSignError" role="alert" class="mt-3 text-sm text-destructive">{{ auditSignError }}</p>
    <div v-if="auditVerification" class="mt-4 text-sm" role="status">
      <p v-if="auditVerification.tamperedCount > 0" class="font-bold text-destructive">Etwas wurde nachträglich verändert: {{ auditVerification.tamperedCount }} von {{ auditVerification.checkedCount }} Einträgen passen nicht mehr.</p>
      <p v-else class="font-semibold">Das Protokoll ist unverändert. {{ auditVerification.checkedCount }} Einträge geprüft.</p>
      <p v-if="auditVerification.unlinkedCount > 0" class="mt-1 text-muted-foreground">{{ auditVerification.unlinkedCount }} Einträge hängen nicht mehr in der Kette. Nach dem Löschen alter Einträge ist das normal.</p>
      <p class="mt-1 text-muted-foreground">Zuletzt versiegelt: {{ formatDateTime(auditVerification.lastSignedAt) }}</p>
    </div>
    <p v-if="auditSignResult" role="status" class="mt-3 text-sm">Versiegelt am {{ formatDateTime(auditSignResult.signedAt) }}, {{ auditSignResult.eventCount }} Einträge.</p>
  </section>
</template>
