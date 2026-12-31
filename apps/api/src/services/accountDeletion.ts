import { AccountDeletionBlockersSchema, type AccountDeletionBlocker } from '@vereinsfunk/contracts'
import type { SupabaseClient } from '@supabase/supabase-js'

export type AccountDeletionResult =
  | { status: 'deleted' }
  | { status: 'blocked'; blockers: AccountDeletionBlocker[] }
  // Die Angaben sind entfernt, der Zugang noch nicht. Ein neuer Aufruf holt nur diesen Schritt nach.
  | { status: 'incomplete'; error: unknown }

export async function loadAccountDeletionBlockers(service: SupabaseClient, accountId: string): Promise<AccountDeletionBlocker[]> {
  const result = await service.rpc('account_deletion_blockers', { target: accountId })
  if (result.error) throw result.error
  return AccountDeletionBlockersSchema.parse({ blockers: result.data }).blockers
}

export async function deleteAccount(service: SupabaseClient, accountId: string, correlationId: string): Promise<AccountDeletionResult> {
  const removed = await service.rpc('delete_account', { target: accountId, correlation: correlationId })
  if (removed.error) {
    if (!removed.error.message.includes('account_deletion_blocked')) throw removed.error
    return { status: 'blocked', blockers: await loadAccountDeletionBlockers(service, accountId) }
  }
  // Soft Delete: Der Auth-Dienst behaelt die Zeile, auf die das Profil verweist, entfernt Adresse und
  // Sitzungen und gibt die Adresse fuer eine neue Registrierung frei.
  const access = await service.auth.admin.deleteUser(accountId, true).catch((error: unknown) => ({ error }))
  return access.error ? { status: 'incomplete', error: access.error } : { status: 'deleted' }
}
