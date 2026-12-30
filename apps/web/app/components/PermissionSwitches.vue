<script setup lang="ts">
import { adminPermissions, permissions as allPermissions, type Permission } from '@vereinsfunk/authorization'
import type { MembershipPermissions, PermissionLock } from '@vereinsfunk/contracts'
import { adminLabels, lockText, permissionLabels } from '../composables/permissionLabels'
import { appModuleRegistry } from '../modules/registry'

// Was schaltbar ist, sagt die API (lockedBecause). Hier wird kein Recht hergeleitet.
const props = defineProps<{ data: MembershipPermissions; busy: boolean }>()
const emit = defineEmits<{ change: [permissions: Permission[], isOn: boolean] }>()

const moduleName = (module: string) => appModuleRegistry[module as keyof typeof appModuleRegistry]?.label ?? 'Verein & Mannschaft'
const isKnown = (permission: string): permission is Permission => (allPermissions as readonly string[]).includes(permission)

interface Row { key: string; label: string; help: string; isOn: boolean; isLocked: boolean; changed: Permission[] }
const row = (key: string, label: string, isOn: boolean, lock: PermissionLock | null, changed: Permission[], module: string, note: string): Row =>
  ({ key, label, isOn, isLocked: lock !== null, changed, help: lock ? lockText(lock, moduleName(module)) : note })

const groups = computed(() => {
  const { admin, permissions, scope } = props.data
  const adminRow = row('admin', adminLabels[scope], admin.on, admin.lockedBecause, [...adminPermissions], 'core', 'Darf hier Mitglieder verwalten und Rechte vergeben.')
  const modules = [...new Set(permissions.map((entry) => entry.module))]
  return [
    { title: 'Verwaltung', rows: [adminRow] },
    ...modules.map((module) => ({
      title: moduleName(module),
      rows: permissions.filter((entry) => entry.module === module).flatMap((entry) => {
        if (!isKnown(entry.permission)) return []
        const note = entry.on === entry.inTemplate ? '' : entry.on ? 'Zusätzlich zur Vorlage.' : 'Aus der Vorlage entzogen.'
        return [row(entry.permission, permissionLabels[entry.permission], entry.on, entry.lockedBecause, [entry.permission], module, note)]
      }),
    })),
  ]
})
</script>

<template>
  <div class="space-y-4">
    <section v-for="group in groups" :key="group.title" class="card p-6">
      <h2 class="font-display text-lg font-bold">{{ group.title }}</h2>
      <ul class="mt-2 divide-y divide-border">
        <li v-for="item in group.rows" :key="item.key" class="flex min-h-11 items-center gap-4 py-3 last:pb-0">
          <div class="min-w-0 flex-1">
            <p :id="`right-${item.key}`" class="text-sm font-semibold">{{ item.label }}</p>
            <p v-if="item.help" :id="`right-${item.key}-help`" class="mt-0.5 text-sm text-muted-foreground">{{ item.help }}</p>
          </div>
          <span class="shrink-0 text-sm font-semibold" aria-hidden="true">{{ item.isOn ? 'An' : 'Aus' }}</span>
          <ShadcnSwitch
            v-if="!item.isLocked"
            :model-value="item.isOn"
            :disabled="busy"
            :aria-labelledby="`right-${item.key}`"
            :aria-describedby="item.help ? `right-${item.key}-help` : undefined"
            @update:model-value="emit('change', item.changed, $event)"
          />
          <span v-else class="sr-only">{{ item.isOn ? 'An' : 'Aus' }}, nicht änderbar</span>
        </li>
      </ul>
    </section>
  </div>
</template>
