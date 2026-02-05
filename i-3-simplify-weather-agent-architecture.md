# I-3: Simplify Weather Assistant Architecture

## Summary

**Context:** The Weather Assistant is implemented using Mastra's `Agent` abstraction with a single tool call for Open-Meteo.

**Issue:** The implementation does not use agent primitives (memory, compaction, skills, sandboxing), so the agent pattern adds unnecessary complexity for a bounded, deterministic task.

**Expected:** Use a simpler workflow/function-style orchestration or add true agent primitives if autonomous behavior is required.

## Where

`src/mastra/agents/index.ts`

```typescript
export const weatherAgent = new Agent({
  name: 'Weather Agent',
  instructions: `...`,
  model: openai('gpt-4o'),
  tools: { weatherTool },
});
```

## Evidence

- The system prompt only instructs the model to call a single tool and format a short response.
- There is no persistence, summarization, skill loading, or sandbox execution.
- The tool returns a complete response payload that can be formatted deterministically without free-form agent loops.

## Impact

- Adds architectural overhead and misclassifies the system as an agent when a workflow/function suffices.
- Makes future requirements (testing, reliability, evaluation) appear heavier than needed for the actual behavior.

## Recommendation

Refactor the weather assistant into a workflow or function that:

1. Calls `weatherTool` deterministically for the requested location.
2. Formats the response using a template or small prompt step with explicit output structure.

**Decision needed:**

- **Option A:** Keep the Agent abstraction and add agent primitives (memory/compaction) to justify the classification.
- **Option B:** Simplify to a workflow/function and update the system classification accordingly.
