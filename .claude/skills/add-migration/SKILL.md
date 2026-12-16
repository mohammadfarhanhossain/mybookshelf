---
name: add-migration
description: Instructions for creating a new database migration following MyBookshelf schema and security standards.
---

# Add Migration Guide

1. **Naming**:
   - Inspect `supabase/migrations/` to find the highest numbered file `0NN`.
   - Name the new file `supabase/migrations/0<NN+1>_<feature_name>.sql`.
   - Never edit an existing migration.

2. **Idempotency**:
   - Use `CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`.
   - Use `DROP POLICY IF EXISTS ... ON ...; CREATE POLICY ...`.
   - Use `DROP TRIGGER IF EXISTS ...; CREATE TRIGGER ...`.
   - Use `CREATE INDEX IF NOT EXISTS ...`.

3. **Performance & Indexing**:
   - Every foreign key column must have an index.
   - For text search, consider trigram index (`gin_trgm_ops`) with `pg_trgm`.

4. **Security & RLS**:
   - Run `ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY;`.
   - Always wrap `auth.uid()` in `(SELECT auth.uid())`.
   - Never write `WITH CHECK (true)` on insert or `USING (true)` on private data.
   - Views exposing user data must specify `WITH (security_invoker = true)`.

5. **After Creating**:
   - Update `src/lib/supabase/database.types.ts` with new table types.
