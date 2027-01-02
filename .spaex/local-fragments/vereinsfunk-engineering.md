---
id: vereinsfunk-engineering
kind: constitution_fragment
atom_source: vereinsfunk-project
tags:
  - architecture
  - security
  - definition-of-done
---
# Vereinsfunk engineering rules

## Architecture

- Before changing code, read `docs/product/implementation-plan.md` and the
  relevant ADRs.
- Code in `apps/*` may import `packages/*`. Domain packages must not depend on
  frameworks.
- TypeScript must use strict mode. Validate every system boundary with Zod.
- Supabase is the source of truth for domain data. Workflow messages carry only
  IDs and small technical metadata.
- Access providers only through interfaces.

## Security and tenant isolation

- Every tenant-scoped table must have an `organization_id` column.
- New exposed tables must have RLS and positive and negative isolation tests.
- Composite foreign keys must prevent cross-tenant references.
- Use the Supabase service role only in APIs and workers, never in the browser.
- Published post versions are immutable. Changes create a new version.
- External actions must be idempotent and audited.
- Keep media private by default. Never log secrets or full media payloads.

## Definition of done

- Relevant tests, typecheck, lint, and build pass.
- Consider migrations, RLS, observability, documentation, and recovery.
- Preserve existing changes made by others.
