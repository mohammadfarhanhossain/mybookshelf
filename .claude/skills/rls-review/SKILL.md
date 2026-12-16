---
name: rls-review
description: Comprehensive security and RLS policy review checklist for MyBookshelf.
---

# RLS Review Checklist

- [ ] **No Unchecked Inserts**: Verify no table has `FOR INSERT WITH CHECK (true)` unless public submission is intentionally allowed.
- [ ] **No Leaked Private Data**: Verify no `USING (true)` policy exists on tables containing user-specific or private records (`book_reviews`, `reading_sessions`, `reading_thoughts`, `messages`, `notifications`).
- [ ] **Query Plan Caching**: Ensure `auth.uid()` is written as `(SELECT auth.uid())` so Postgres calculates it once per query rather than once per row.
- [ ] **Connection Checks**: Use `STABLE SECURITY DEFINER` helper functions (`are_connected`, `are_friends`, `is_follower`) for complex join checks in policies.
- [ ] **Views Security**: Any SQL view that exposes private data must have `WITH (security_invoker = true)` and revoked `anon` permissions.
