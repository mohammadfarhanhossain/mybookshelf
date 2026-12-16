---
name: perf-audit
description: Performance auditing recipes to detect N+1 queries, unbounded selects, and unindexed joins.
---

# Performance Audit Recipes

Run these checks across the codebase:

1. **Find `await` inside loops (N+1 queries)**:
   ```bash
   grep -rn "for (" src/app/actions/ | grep "await"
   grep -rn "\.map(async" src/
   ```

2. **Find unbounded `select('*')`**:
   ```bash
   grep -rn "select('\*')" src/
   ```

3. **Find unescaped `.or()` and `.ilike()`**:
   ```bash
   grep -rn "\.or(\`" src/
   grep -rn "\.ilike(" src/
   ```

4. **Verify Foreign Key Indexes**:
   Review migrations to ensure every column with `REFERENCES` has a corresponding `CREATE INDEX IF NOT EXISTS`.
