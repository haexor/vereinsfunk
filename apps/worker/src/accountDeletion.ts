import { createClient } from '@supabase/supabase-js'
import type { WorkerEnvironment } from '@vereinsfunk/config'
import { UuidSchema } from '@vereinsfunk/contracts'

// specs/011: Die API entfernt erst die Angaben, dann den Zugang im Auth-Dienst. Faellt der zweite
// Schritt aus und die Person versucht es nicht noch einmal, holt ihn der Worker nach.

export interface AccountDeletionDependencies {
  listPending(): Promise<string[]>
  removeAccess(accountId: string): Promise<void>
  log(fields: Record<string, unknown>, message: string): void
}
export interface AccountDeletionRunner { run(): Promise<void> }

export async function finishAccountDeletions({ listPending, removeAccess, log }: AccountDeletionDependencies): Promise<void> {
  for (const accountId of await listPending()) {
    // Ein Fehler haelt die uebrigen nicht auf; der naechste Takt versucht es wieder.
    await removeAccess(accountId).catch((error: unknown) => {
      log({ err: error, accountId }, 'account deletion: auth user could not be removed')
    })
  }
}

export function createAccountDeletionRunner(
  config: Pick<WorkerEnvironment, 'SUPABASE_URL' | 'SUPABASE_SERVICE_ROLE_KEY'>,
  log: AccountDeletionDependencies['log'],
): AccountDeletionRunner {
  const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  return {
    run: () => finishAccountDeletions({
      log,
      async listPending() {
        const { data, error } = await supabase.rpc('pending_account_deletions')
        if (error) throw error
        return UuidSchema.array().parse(data)
      },
      async removeAccess(accountId) {
        const { error } = await supabase.auth.admin.deleteUser(accountId, true)
        if (error) throw error
      },
    }),
  }
}
