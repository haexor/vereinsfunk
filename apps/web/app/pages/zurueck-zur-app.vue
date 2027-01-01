<script setup lang="ts">
// specs/011: Hier landet der Browser, wenn jemand einen Kanal aus der installierten App verbindet. Ob die
// Person im Browser angemeldet ist, ist egal.
definePageMeta({ layout: 'auth' })
useHead({ title: 'Zurück zur App — Vereinsfunk', meta: [{ name: 'robots', content: 'noindex, nofollow' }] })

const route = useRoute()
const errorMessage = computed(() => oauthErrorMessage(route.query.oauthError))
const code = computed(() => (/^\d{6}$/.test(String(route.query.code)) ? String(route.query.code) : null))
</script>

<template>
  <div class="text-center">
    <template v-if="code && !errorMessage">
      <h1 class="font-display text-xl font-extrabold">Trage diesen Code in der App ein</h1>
      <p class="my-5 font-display text-3xl font-extrabold tracking-[.2em]">{{ code }}</p>
      <p class="text-sm text-muted-foreground">Er gilt zehn Minuten. Gib ihn niemandem weiter: Wer ihn hat, kann deinen Kanal mit dem eigenen Verein verbinden.</p>
      <p class="mt-3 text-sm text-muted-foreground">Hast du das Verbinden nicht selbst in der App gestartet? Dann schließe diese Seite.</p>
    </template>
    <template v-else>
      <h1 class="font-display text-xl font-extrabold">Die Verbindung hat nicht geklappt</h1>
      <p class="mt-2 text-sm text-muted-foreground">{{ errorMessage || 'Hier fehlt der Code.' }}</p>
      <p class="mt-3 text-sm text-muted-foreground">Schließe diese Seite und versuche es in der App noch einmal.</p>
    </template>
  </div>
</template>
