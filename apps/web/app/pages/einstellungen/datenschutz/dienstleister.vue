<script setup lang="ts">
import { useClubAdmin } from '../../../composables/useClubAdmin'

const { canManage, clubId } = await useClubAdmin()
</script>

<template>
  <div>
    <PageHeader title="Dienstleister" back-to="/einstellungen/datenschutz" back-label="Zurück zum Datenschutz">
      Diese Firmen verarbeiten Daten für euch.
    </PageHeader>

    <ClubAdminGate :can-manage="canManage">
      <ProcessorAgreements :organization-id="clubId" class="max-w-3xl" />
    </ClubAdminGate>
  </div>
</template>
