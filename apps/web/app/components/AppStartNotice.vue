<script setup lang="ts">
import type { AppStartProblem } from '../composables/useAppStart'

// specs/011: steht in der App anstelle der Seite, wenn sie nicht starten kann.
defineProps<{ problem: AppStartProblem }>()

const updateUrl = webUrl('/app').toString()
const retry = () => window.location.reload()
</script>

<template>
  <main class="grid min-h-screen place-items-center bg-oat px-4 py-10">
    <section role="alert" class="card w-full max-w-[420px] p-6 text-center sm:p-8">
      <template v-if="problem === 'offline'">
        <h1 class="font-display text-xl font-extrabold">Keine Verbindung</h1>
        <p class="mt-2 text-sm text-muted-foreground">Vereinsfunk ist gerade nicht erreichbar. Du bleibst angemeldet.</p>
        <ShadcnButton class="mt-6 min-h-11 w-full" @click="retry">Erneut versuchen</ShadcnButton>
      </template>
      <template v-else>
        <h1 class="font-display text-xl font-extrabold">Diese Version ist zu alt</h1>
        <p class="mt-2 text-sm text-muted-foreground">Installiere die neue Version, um weiterzumachen. Deine Daten bleiben erhalten.</p>
        <ShadcnButton as-child class="mt-6 min-h-11 w-full"><a :href="updateUrl">Neue Version laden</a></ShadcnButton>
      </template>
    </section>
  </main>
</template>
