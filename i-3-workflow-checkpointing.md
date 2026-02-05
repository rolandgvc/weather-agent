# I-3: Workflow checkpointing and resumability

## Summary

**Context:** The weather workflow fetches geocoding and forecast data, then runs an LLM planning step.

**Issue:** The workflow does not persist intermediate results or enable checkpointing, so any failure in the planning step forces a full re-run of API calls.

**Impact:** Retries waste external API calls and add latency, and operators cannot resume from a known-good state.

## Where

`src/mastra/workflows/index.ts` lines 176-186

```typescript
const weatherWorkflow = createWorkflow({ ... })
  .then(fetchWeather)
  .then(planActivities);

weatherWorkflow.commit();
```

## Evidence

- No persistence or checkpointing configuration is specified for the workflow.
- `fetchWeather` always executes again if `planActivities` fails or times out.

## Recommendation

Introduce checkpointing or state persistence between steps so retries can resume without repeating weather API calls.

**Decision needed:**
- Option A: Use Mastra workflow checkpointing (if available) to persist step outputs.
- Option B: Persist the `forecast` result in an external store and hydrate it when resuming the workflow.
- Option C: Add a lightweight cache keyed by city + date to reuse recent `fetchWeather` results.
