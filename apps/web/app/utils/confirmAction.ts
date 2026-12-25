import { shallowRef } from 'vue'

export interface ConfirmRequest {
  title: string
  description?: string
  // Beschriftung der Aktion, z. B. "Löschen" -- nie nur "OK".
  action: string
}

// Modulweit statt je Seite: geschrieben wird nur nach einem Klick im Browser, nie beim Rendern auf
// dem Server. ConfirmDialog.vue zeigt die offene Anfrage an.
export const pendingConfirm = shallowRef<(ConfirmRequest & { settle: (confirmed: boolean) => void }) | null>(null)

/** Fragt vor dem Loeschen oder Widerrufen nach. true, wenn die Person bestaetigt. */
export function confirmAction(request: ConfirmRequest): Promise<boolean> {
  pendingConfirm.value?.settle(false)
  return new Promise((resolve) => {
    pendingConfirm.value = {
      ...request,
      settle: (confirmed) => {
        pendingConfirm.value = null
        resolve(confirmed)
      },
    }
  })
}
