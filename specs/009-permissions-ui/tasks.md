# Tasks: Oberfläche „Rechte vergeben“

## Grundlage

- [X] T001 Tests und `withPermission`, `isAdjusted` in `packages/authorization/src/index.ts` (FR-002, FR-003)
- [X] T002 Antwortschema `MembershipPermissionsSchema` in `packages/contracts/src/memberships.ts`
- [X] T003 `loadMembership` nach `apps/api/src/services/membership.ts` ziehen, `PATCH` nach `apps/api/src/routes/memberPermissions.ts`
- [X] T004 Tests und `GET /v1/memberships/:scope/:membershipId/permissions` in `memberPermissions.ts`: 403, 404, Sperrgründe `owner`, `foreign_rights`, `module_off`, `not_held`, Rechte je Ebene, `otherAssignments` (FR-004, FR-005)

## US1 und US2 - Admin-Schalter und einzelne Rechte

- [X] T005 `apps/web/app/composables/permissionLabels.ts` (vollständig über `Record<Permission, …>`, SC-003); `team_manager` heißt „Trainer“ (FR-009)
- [X] T006 `apps/web/app/components/PermissionSwitches.vue` und Zeile in `DESIGN.md` (FR-010)
- [X] T007 Seite `apps/web/app/pages/mitglieder/rechte/index.vue`: Zuteilungen der gewählten Gruppe, Hinweis ohne Recht, Verweis auf Einladung (FR-001)
- [X] T008 Seite `apps/web/app/pages/mitglieder/rechte/[id].vue`: Speichern je Schalter, Rückfrage beim eigenen Admin, Neuladen bei 409 (FR-006, FR-007)
- [X] T009 Navigation in `modules/areas.ts` und `modules/frameworkNavigation.ts`
- [X] T010 Web-Tests für beide Seiten und die Navigation

## US3 - Von der Person zu den Rechten

- [X] T011 `AccessRoleRow.vue`: „Admin“, „angepasst“, Link „Rechte“, Rückfrage beim Vorlagenwechsel mit Abweichungen (FR-008), mit Test

## Abschluss

- [X] T012 `quickstart.md`: Prüfungen und die App bei 360 px
