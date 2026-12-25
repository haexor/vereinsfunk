<script setup lang="ts">
import { LogOut, UserRound } from '@lucide/vue'
import { initialsOf } from '../utils/initials'

defineProps<{
  displayName: string
  roleLabel: string
  showProfileLink?: boolean
}>()
</script>

<template>
  <ShadcnDropdownMenu>
    <ShadcnDropdownMenuTrigger as-child>
      <button
        type="button"
        class="focus-ring grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink/10 text-xs font-bold text-ink"
        :aria-label="`Konto von ${displayName}`"
      >
        {{ initialsOf(displayName) }}
      </button>
    </ShadcnDropdownMenuTrigger>
    <ShadcnDropdownMenuContent align="end" class="w-56">
      <ShadcnDropdownMenuLabel>
        <span class="block truncate">{{ displayName }}</span>
        <span class="block text-xs font-normal text-muted-foreground">{{ roleLabel }}</span>
      </ShadcnDropdownMenuLabel>
      <ShadcnDropdownMenuSeparator />
      <ShadcnDropdownMenuItem v-if="showProfileLink" as-child>
        <NuxtLink to="/profil"><UserRound :size="16" /> Profil</NuxtLink>
      </ShadcnDropdownMenuItem>
      <ShadcnDropdownMenuItem @select="signOut()"><LogOut :size="16" /> Abmelden</ShadcnDropdownMenuItem>
    </ShadcnDropdownMenuContent>
  </ShadcnDropdownMenu>
</template>
