<script setup lang="ts">
import { useClubAdmin } from '../../../composables/useClubAdmin'

const { canManage, clubId } = await useClubAdmin()
</script>

<template>
  <div>
    <PageHeader title="Änderungsprotokoll" back-to="/einstellungen/datenschutz" back-label="Zurück zum Datenschutz">
      Zeigt, dass niemand nachträglich etwas verändert hat.
    </PageHeader>

    <ClubAdminGate :can-manage="canManage">
      <LegalAuditChain :organization-id="clubId" class="max-w-3xl" />
    </ClubAdminGate>
  </div>
</template>
