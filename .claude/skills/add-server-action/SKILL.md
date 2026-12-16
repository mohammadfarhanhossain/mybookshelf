---
name: add-server-action
description: Standard structure and safety rules for creating server actions in MyBookshelf.
---

# Add Server Action Guide

1. **File Location**:
   - Place in `src/app/actions/<domain>.ts`.
   - Start file with `"use server"`.

2. **Standard Execution Flow**:
   - Validate inputs using Zod or `isValidUUID()` / `sanitizeFilterValue()`.
   - Check authentication using `getUser()` or `getUserWithProfile()` from `@/lib/supabase/server`.
   - Construct Supabase client with `createClient()`.
   - Explicitly specify columns in `.select('id, title, ...')` — never use unbounded `select('*')`.
   - For list queries, always apply `.range(offset, offset + limit - 1)`.
   - Avoid N+1 query loops: batch fetch relational data in one query with `.in('id', ids)`.
   - Revalidate cache using `revalidatePath(...)` or tags.
   - Return `{ data, error }` or typed entity response.
