# Data Model

Keine neuen Tabellen. Sechs Migrationen ändern Regeln:

| Migration | Inhalt |
|---|---|
| `2026122501_approval_publication_integrity.sql` | `reresolve_approval_route`, `decide_approval_stage`, `claim_publication_for_execution`, `accept_text_generation_candidate`, `schedule_publication` (setzt `posts.scheduled_for`), Sicht `stalled_approval_requests`, Nachtrag für `posts.scheduled_for` und `posts.status` |
| `2026122502_tenant_and_audit_hardening.sql` | Spaltenrechte `departments` (`name`, `archived_at`), Leserichtlinien `publications` und `publication_attempts`, Speicherrichtlinie ohne `rendered-media`, letzter Eigentümer, Reihenfolge der Audit-Kette, Speicherverbrauch ohne gelöschte Marken-Dateien |
| `2026122503_consent_evidence_retention.sql` | `select_expired_consent_evidence` |
| `2026122504_text_workshop_and_channel_keys.sql` | `ON DELETE SET NULL (<spalte>)` für Werkstatt-Fremdschlüssel, eindeutiger Kanal nur unter nicht archivierten |
| `2026122505_stalled_job_recovery.sql` | `start_brand_website_analysis`, `claim_pending_vision_provider_comparison_run`, `claim_stalled_generation_candidates` |
| `2026122506_playerboard_integrity.sql` | `playerboard_review_photo_consent`, Freigabe manueller Veo-Zuordnungen beim Löschen eines Spielers |

Zustandsübergänge Beitrag: `scheduled` → `published` nach erfolgreicher Veröffentlichung der aktuellen Fassung; `scheduled` → `changes_requested` bei ungültiger Freigabe; `scheduled` → `draft_ready` bei neuer Fassung, offene Einplanung → `cancelled`.
