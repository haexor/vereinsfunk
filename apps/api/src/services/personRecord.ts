import { hasPermission } from '@vereinsfunk/authorization'
import { PersonRecordSchema, type PersonRecord } from '@vereinsfunk/contracts'
import { DIRECTORY_PERSON_COLUMNS, mapDirectoryPersonRow } from '../apiMappers.js'
import { findDisabledModule, permissionScopeKey } from '../auth.js'
import { CONSENT_RECORD_SELECT, type ConsentRecordRow } from '../routes/shared.js'
import { fetchAllRows } from '../supabase.js'
import { CONSENT_REQUEST_SELECT, mapConsentRequestRow, type ConsentRequestRow } from './consent.js'
import { CONSENT_PERMISSIONS, type PeopleListContext } from './peopleList.js'
import { loadPersonAccess } from './personAccess.js'
import { isLive, personConsent } from './personConsent.js'
import { loadAssignments, scopesOfPerson } from './personGroups.js'
import { resolveRolesForScopes } from './scopeAuthorization.js'

/**
 * Angaben, Zugang und Einwilligung einer Person. Ob sie sichtbar ist, entscheidet allein RLS mit dem Nutzer-Client;
 * null heisst deshalb "unbekannt" und "nicht sichtbar" zugleich.
 */
export async function loadPersonRecord(
  context: PeopleListContext,
  auth: { userId: string; accessToken: string },
  personId: string,
): Promise<PersonRecord | null> {
  const { client, service, roleProvider, moduleStatusProvider } = context
  const found = await client.from('directory_people').select(DIRECTORY_PERSON_COLUMNS).eq('id', personId).maybeSingle()
  if (found.error) throw found.error
  if (!found.data) return null
  const person = mapDirectoryPersonRow(found.data)

  const access = await loadPersonAccess(context, auth, person.organizationId, { personId: person.id, accountId: person.profileId })
  const assignments = await loadAssignments(service, person.id)
  const hasOtherAssignments = assignments.length > person.assignments.length
  const scopes = scopesOfPerson(person.organizationId, assignments)
  const rolesByScope = await resolveRolesForScopes(roleProvider, auth, scopes)
  // Jede Gruppe der Person zaehlt: das Recht in einer genuegt.
  const granted = (await Promise.all(scopes.map(async (scope) => {
    const permissions = CONSENT_PERMISSIONS.filter((permission) => hasPermission(rolesByScope.get(permissionScopeKey(scope)) ?? [], permission))
    return permissions.length > 0 && (await findDisabledModule(moduleStatusProvider, permissions, scope)) === null ? permissions : []
  }))).flat()
  if (granted.length === 0) return PersonRecordSchema.parse({ person, hasOtherAssignments, access, consent: null })
  const canManage = granted.includes('consent.manage')

  const [records, requests] = await Promise.all([
    fetchAllRows<ConsentRecordRow>((from, to) =>
      service.from('consent_records').select(CONSENT_RECORD_SELECT).eq('organization_id', person.organizationId).eq('directory_person_id', person.id).order('id').range(from, to) as never),
    fetchAllRows<ConsentRequestRow>((from, to) =>
      service.from('consent_requests').select(CONSENT_REQUEST_SELECT).eq('organization_id', person.organizationId).eq('directory_person_id', person.id).order('id').range(from, to) as never),
  ])
  const now = new Date()
  const openRequest = requests.filter((row) => row.status === 'sent' && Date.parse(row.expires_at) > now.getTime())
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]
  const declinedAt = requests.flatMap((row) => (row.status === 'declined' && row.responded_at ? [row.responded_at] : []))
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null
  const { state, record } = personConsent(records, { isMinor: person.isMinor, hasOpenRequest: openRequest !== undefined, declinedAt }, now)

  return PersonRecordSchema.parse({
    person,
    hasOtherAssignments,
    access,
    consent: {
      state,
      record: record && {
        id: record.id, origin: record.origin, scopeStructured: record.scope_structured, signedAt: record.signed_at, signerName: canManage ? record.signer_name : null,
        signerRole: record.signer_role, guardianConfirmed: record.guardian_confirmed, validFrom: record.valid_from, validUntil: record.valid_until, revokedAt: record.revoked_at,
      },
      liveRecordIds: records.filter(isLive).map((row) => row.id),
      openRequest: canManage && openRequest ? mapConsentRequestRow(openRequest) : null,
      canManage,
    },
  })
}
