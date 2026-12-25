<script setup lang="ts">
// Der eine Bestaetigungsdialog der App; Seiten oeffnen ihn ueber confirmAction().
const route = useRoute()
// Wer die Seite verlaesst, hat nicht bestaetigt.
watch(() => route.fullPath, () => pendingConfirm.value?.settle(false))

// Escape schliesst ueber update:open; ein Klick daneben schliesst einen AlertDialog nicht.
function onOpenChange(open: boolean) {
  if (!open) pendingConfirm.value?.settle(false)
}
</script>

<template>
  <ShadcnAlertDialog :open="pendingConfirm !== null" @update:open="onOpenChange">
    <ShadcnAlertDialogContent v-if="pendingConfirm" class="w-[calc(100%-2rem)] max-w-md rounded-2xl sm:rounded-2xl">
      <ShadcnAlertDialogHeader>
        <ShadcnAlertDialogTitle class="font-display">{{ pendingConfirm.title }}</ShadcnAlertDialogTitle>
        <ShadcnAlertDialogDescription :class="{ 'sr-only': !pendingConfirm.description }">{{ pendingConfirm.description ?? 'Bitte bestätigen oder abbrechen.' }}</ShadcnAlertDialogDescription>
      </ShadcnAlertDialogHeader>
      <ShadcnAlertDialogFooter>
        <ShadcnAlertDialogCancel class="border-input">Abbrechen</ShadcnAlertDialogCancel>
        <ShadcnButton variant="destructive" @click="pendingConfirm.settle(true)">{{ pendingConfirm.action }}</ShadcnButton>
      </ShadcnAlertDialogFooter>
    </ShadcnAlertDialogContent>
  </ShadcnAlertDialog>
</template>
