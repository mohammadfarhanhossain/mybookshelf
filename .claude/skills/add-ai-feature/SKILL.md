---
name: add-ai-feature
description: Guide for wiring server-side Claude AI features into MyBookshelf.
---

# Add AI Feature Guide

1. **Client Isolation**:
   - Anthropic API key must never be exposed to the browser.
   - Use `src/lib/ai.ts` with `import "server-only"`.

2. **Standard 4-Step Pattern**:
   For any AI action:
   1. **Rate Limit**: Check user's daily usage limit in `ai_usage` table. If exceeded, return friendly message.
   2. **Cache Check**: Check `ai_insights` for cached generation by `(owner_id, kind, ref_id)`. If found, return cached result immediately.
   3. **Model Invocation**: Call Claude via Anthropic SDK with appropriate prompt and system prompt.
   4. **Persist & Log**: Store response into `ai_insights` and record usage in `ai_usage`.
