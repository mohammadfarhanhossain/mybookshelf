# MyBookshelf — Developer & AI Assistant Guidelines

## Architecture & Code Guidelines

1. **Backend**:
   - All backend logic resides in server actions in `src/app/actions/`.
   - Never write direct database mutation logic in client components.
   - Always instantiate the Supabase client using `createClient()` from `@/lib/supabase/server`.
   - Retrieve current authenticated user via `getUser()` or `getUserWithProfile()` from `@/lib/supabase/server` (which are cached per request using `React.cache`).

2. **Database & Migrations**:
   - **Never edit an applied migration.** Always create a new file `supabase/migrations/0NN_short_name.sql`.
   - Write all SQL migrations idempotently (`IF NOT EXISTS`, `DROP POLICY IF EXISTS`, `DO $$ BEGIN ... END $$`).
   - Every foreign key must be indexed.
   - Run RLS checks:
     - Wrap `auth.uid()` as `(SELECT auth.uid())` for query plan caching.
     - Never use `USING (true)` or `WITH CHECK (true)` on private tables.
     - Views exposing private data must set `security_invoker = true`.

3. **Performance & Query Hygiene**:
   - Never use unbounded queries or raw `select('*')`. Explicitly list needed columns.
   - Always paginate list queries with `.range(from, to)`.
   - Prevent N+1 query loops: batch fetch relationships in a single query with `.in('id', ids)` or embedded selects.
   - Perform aggregations (counts, sums, totals) in SQL / RPC rather than downloading rows to JavaScript.

4. **Security & Input Sanitization**:
   - Never interpolate unescaped user text into PostgREST filter strings (`.or()`, `.ilike()`).
   - Use `sanitizeFilterValue(input)` from `@/lib/utils` to strip `, ( ) * % \ . "`.
   - Validate client-provided entity IDs as UUIDs using `isValidUUID(id)`.

5. **UI & Components**:
   - Use shadcn/ui components in `src/components/ui/`.
   - Do not invoke synchronous `setState()` directly inside an effect body without state guard.
   - Ensure JSX escapes quote entities (`&apos;`, `&quot;`).

6. **Checks**:
   - Run `npm run typecheck` (`tsc --noEmit`) and `npm run lint` before committing.
