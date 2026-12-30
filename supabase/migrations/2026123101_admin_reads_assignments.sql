-- specs/009: Admin ist, wer member.invite hat -- auch nur als Zusatz. Die Lese-Richtlinien von Verein
-- und Abteilung verlangten noch organization.manage bzw. department.manage; fuer Mannschaften hat das
-- 2026123002 schon nachgezogen.
alter policy organization_memberships_select on public.organization_memberships
  using (
    user_id = auth.uid()
    or authz.has_organization_permission(organization_id, 'organization.manage')
    or authz.has_organization_permission(organization_id, 'member.invite')
  );

alter policy department_memberships_select on public.department_memberships
  using (
    user_id = auth.uid()
    or authz.has_department_permission(department_id, 'department.manage')
    or authz.has_department_permission(department_id, 'member.invite')
  );
