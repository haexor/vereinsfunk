<script setup lang="ts">
const { problem } = useAppStart()
</script>

<template>
  <NuxtLoadingIndicator color="#caff4a" :height="3" />
  <AppStartNotice v-if="problem" :problem="problem" />
  <NuxtLayout v-else>
    <NuxtPage />
  </NuxtLayout>
  <ConfirmDialog />
</template>
