-- Audit rows are append-only and must survive staff deletion. Keeping the FK
-- makes deleting a profile fail because the FK tries to null or block the actor
-- column, which the append-only trigger rejects.
alter table public.audit_logs drop constraint audit_logs_actor_id_fkey;
