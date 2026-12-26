<script setup lang="ts">
// Der eine Bestaetigungsdialog der App; Seiten oeffnen ihn ueber confirmAction().
const route = useRoute()
// Wer die Seite verlaesst, hat nicht bestaetigt.
watch(() => route.fullPath, () => pendingConfirm.value?.settle(false))

const reason = ref('')
watch(pendingConfirm, () => { reason.value = '' })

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
      <UiTextarea v-if="pendingConfirm.reason" v-model="reason" :label="pendingConfirm.reason.label" :maxlength="pendingConfirm.reason.maxLength" rows="3" />
      <ShadcnAlertDialogFooter>
        <ShadcnAlertDialogCancel class="border-input">Abbrechen</ShadcnAlertDialogCancel>
        <ShadcnButton :variant="pendingConfirm.isHarmless ? 'default' : 'destructive'" @click="pendingConfirm.settle(true, reason)">{{ pendingConfirm.action }}</ShadcnButton>
      </ShadcnAlertDialogFooter>
    </ShadcnAlertDialogContent>
  </ShadcnAlertDialog>
</template>
