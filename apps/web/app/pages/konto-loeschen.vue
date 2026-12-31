<script setup lang="ts">
// specs/011: oeffentlich, weil die App-Stores eine Adresse zum Loeschen ausserhalb der App verlangen.
definePageMeta({ layout: 'auth' })
useHead({ title: 'Konto löschen — Vereinsfunk' })

const route = useRoute()
// Die Sitzung kennt nur der Browser.
const isSignedIn = ref<boolean | null>(null)
async function checkSession() {
  const { data } = await useSupabaseClient().auth.getSession()
  isSignedIn.value = data.session !== null
}
onMounted(checkSession)
// Wer hier selbst geloescht hat, bleibt auf der Seite; nur die Adresse aendert sich.
watch(() => route.query.geloescht, checkSession)
const isDeleted = computed(() => route.query.geloescht === '1' && isSignedIn.value === false)
</script>

<template>
  <div v-if="isDeleted" role="status">
    <h1 class="font-display text-xl font-extrabold">Dein Konto ist gelöscht.</h1>
    <p class="mt-2 text-sm text-muted-foreground">Du bist auf allen Geräten abgemeldet.</p>
  </div>
  <div v-else>
    <h1 class="font-display text-xl font-extrabold" :class="{ 'sr-only': isSignedIn }">Konto bei Vereinsfunk löschen</h1>
    <!-- Bringt ihre eigene Ueberschrift mit. -->
    <AccountDeletionCard v-if="isSignedIn" />
    <template v-else>
      <ol class="mt-4 list-decimal space-y-2 pl-5 text-sm">
        <li>Melde dich mit der E-Mail-Adresse deines Kontos an.</li>
        <li>Wähle „Konto löschen“ und bestätige.</li>
      </ol>
      <p class="mt-4 text-sm text-muted-foreground">Gelöscht werden dein Zugang, dein Anzeigename, deine Gespräche mit dem Assistenten und Texte, aus denen noch kein Beitrag wurde. Beim Verein bleiben deine Beiträge und das, was er unter „Mitglieder“ über dich eingetragen hat.</p>
      <ShadcnButton as-child class="mt-6 min-h-11 w-full"><NuxtLink to="/anmelden?redirect=/konto-loeschen">Anmelden</NuxtLink></ShadcnButton>
    </template>
  </div>
</template>
