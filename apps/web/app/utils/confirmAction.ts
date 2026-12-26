import { shallowRef } from 'vue'

export interface ConfirmRequest {
  title: string
  description?: string
  // Beschriftung der Aktion, z. B. "Löschen" -- nie nur "OK".
  action: string
  // Nichts geht verloren: der Knopf ist dann nicht rot.
  isHarmless?: boolean
}

interface PendingConfirm extends ConfirmRequest {
  // Gesetzt, wenn der Dialog ein freiwilliges Textfeld fuer den Grund zeigt.
  reason?: { label: string; maxLength: number }
  settle: (confirmed: boolean, reason?: string) => void
}

// Modulweit statt je Seite: geschrieben wird nur nach einem Klick im Browser, nie beim Rendern auf
// dem Server. ConfirmDialog.vue zeigt die offene Anfrage an.
export const pendingConfirm = shallowRef<PendingConfirm | null>(null)

function ask(request: Omit<PendingConfirm, 'settle'>): Promise<{ reason?: string } | null> {
  pendingConfirm.value?.settle(false)
  return new Promise((resolve) => {
    pendingConfirm.value = {
      ...request,
      settle: (confirmed, reason) => {
        pendingConfirm.value = null
        resolve(confirmed ? { reason: reason?.trim() || undefined } : null)
      },
    }
  })
}

/** Fragt nach, bevor etwas verloren geht (Loeschen, Widerrufen, Verwerfen). true, wenn die Person bestaetigt. */
export async function confirmAction(request: ConfirmRequest): Promise<boolean> {
  return (await ask(request)) !== null
}

/** Wie confirmAction, mit einem freiwilligen Grund. null, wenn die Person abbricht. */
export function confirmWithReason(
  request: ConfirmRequest & { reason: { label: string; maxLength: number } },
): Promise<{ reason?: string } | null> {
  return ask(request)
}
