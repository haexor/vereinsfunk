import { resolveBrand } from '@vereinsfunk/domain'
import { z } from 'zod'
import type { ActiveScope } from '../composables/useScope'
import { BrandAssetRowSchema, DepartmentBrandRowSchema, OrganizationBrandRowSchema, TeamBrandRowSchema } from './brandPageRows'
import type { BrandColors } from './sidebarBrand'
import { resolveSidebarLogoAsset } from './sidebarLogo'

const COLORS_AND_LOGO = { primary_color: true, accent_color: true, logo_asset_id: true } as const
const OrganizationRowSchema = OrganizationBrandRowSchema
  .pick({ ...COLORS_AND_LOGO, allow_department_overrides: true, locked_fields: true })
  .extend({ organization_id: z.uuid() })
const DepartmentRowSchema = DepartmentBrandRowSchema
  .pick({ ...COLORS_AND_LOGO, department_id: true, allow_team_overrides: true, locked_fields: true })
const TeamRowSchema = TeamBrandRowSchema.pick({ ...COLORS_AND_LOGO, team_id: true })
const LogoRowSchema = BrandAssetRowSchema
  .pick({ id: true, department_id: true, team_id: true, kind: true, object_path: true, status: true })
  .extend({ organization_id: z.uuid() })

export interface GroupBrandRows {
  organizations: z.infer<typeof OrganizationRowSchema>[]
  departments: z.infer<typeof DepartmentRowSchema>[]
  teams: z.infer<typeof TeamRowSchema>[]
  logos: z.infer<typeof LogoRowSchema>[]
}

export interface GroupBrands extends GroupBrandRows {
  // Geladene Vereine; einer ohne Markenprofil steht hier, hat aber keine Zeile.
  organizationIds: readonly string[]
}

export interface GroupBrand extends BrandColors {
  logoPath: string | null
}

// Eine ungueltige Zeile nimmt nur ihre eigene Gruppe aus dem Spiel, die dann von oben erbt.
function validRows<T>(schema: z.ZodType<T>, rows: readonly unknown[]): T[] {
  return rows.flatMap((row) => {
    const parsed = schema.safeParse(row)
    return parsed.success ? [parsed.data] : []
  })
}

export function parseGroupBrands(
  organizationIds: readonly string[],
  rows: Record<keyof GroupBrandRows, readonly unknown[]>,
): GroupBrands {
  return {
    organizationIds,
    organizations: validRows(OrganizationRowSchema, rows.organizations),
    departments: validRows(DepartmentRowSchema, rows.departments),
    teams: validRows(TeamRowSchema, rows.teams),
    logos: validRows(LogoRowSchema, rows.logos),
  }
}

/** Marke der Gruppe mit Vererbung und Sperren; null, solange ihr Verein nicht geladen ist. */
export function resolveGroupBrand(brands: GroupBrands | null, scope: ActiveScope | null): GroupBrand | null {
  if (!brands || !scope || !brands.organizationIds.includes(scope.organizationId)) return null
  const organization = brands.organizations.find((row) => row.organization_id === scope.organizationId)
  const department = brands.departments.find((row) => row.department_id === scope.departmentId)
  const team = brands.teams.find((row) => row.team_id === scope.teamId)

  // Ohne eigene Zeile gelten die Spaltenstandards: Abweichen ist erlaubt.
  const organizationLevel = {
    primaryColor: organization?.primary_color,
    accentColor: organization?.accent_color,
    logoAssetId: organization?.logo_asset_id,
    allowDepartmentOverrides: organization?.allow_department_overrides ?? true,
    lockedFields: organization?.locked_fields ?? [],
  }
  const departmentLevel = {
    primaryColor: department?.primary_color,
    accentColor: department?.accent_color,
    logoAssetId: department?.logo_asset_id,
    allowTeamOverrides: department?.allow_team_overrides ?? true,
    lockedFields: department?.locked_fields ?? [],
  }
  const resolved = resolveBrand(
    organizationLevel,
    scope.departmentId ? departmentLevel : null,
    team && { primaryColor: team.primary_color, accentColor: team.accent_color, logoAssetId: team.logo_asset_id },
  )
  // Auch ein nur hochgeladenes, nicht ausgewaehltes Logo zaehlt bloss, wo die Gruppe eines fuehren darf.
  const departmentLogoAllowed =
    organizationLevel.allowDepartmentOverrides && !organizationLevel.lockedFields.includes('logoAssetId')
  const teamLogoAllowed =
    departmentLogoAllowed && departmentLevel.allowTeamOverrides && !departmentLevel.lockedFields.includes('logoAssetId')
  const logo = resolveSidebarLogoAsset(
    brands.logos
      .filter((row) => row.organization_id === scope.organizationId)
      .map((row) => ({
        id: row.id,
        departmentId: row.department_id,
        teamId: row.team_id,
        kind: row.kind,
        objectPath: row.object_path,
        status: row.status,
      })),
    {
      departmentId: departmentLogoAllowed ? scope.departmentId : null,
      teamId: teamLogoAllowed ? scope.teamId : null,
    },
    resolved.logoAssetId,
  )
  return { primaryColor: resolved.primaryColor, accentColor: resolved.accentColor, logoPath: logo?.objectPath ?? null }
}
