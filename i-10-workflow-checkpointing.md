# I-10: Workflow missing checkpointing between steps

## Summary

**Context:** The weather workflow chains `fetchWeather` and `planActivities` without persisting intermediate state.

**Issue:** A failure in `planActivities` forces a full rerun, including external API calls, because the forecast data is not checkpointed.

**Impact:** Transient LLM failures or output validation failures will re-trigger upstream API calls, increasing latency and cost and making recovery harder.

## Where

- `src/mastra/workflows/index.ts` lines 176-186

```ts
const weatherWorkflow = createWorkflow({
  id: 'weather-workflow',
  inputSchema: z.object({ city: z.string().describe('The city to get the weather for') }),
  outputSchema: z.object({ activities: z.string() }),
})
  .then(fetchWeather)
  .then(planActivities);

weatherWorkflow.commit();
```

## Evidence

- The workflow does not store or persist the forecast output between steps.
- There is no checkpoint or resume mechanism in the current chain definition.

## Recommendation

Introduce a checkpointing strategy for the workflow:

1. Persist `fetchWeather` output to a workflow state store or cache (e.g., Mastra state persistence or a simple key-value cache keyed by request ID).
2. Configure the workflow to resume from the persisted forecast when `planActivities` fails.
3. Optionally add a TTL for cached forecasts to avoid stale data.

**Decision needed:**

- Should checkpointing live inside Mastra workflow state (preferred), or should it be externalized to a lightweight cache keyed by city + timestamp?
