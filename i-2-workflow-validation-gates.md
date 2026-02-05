# I-2: Workflow validation gates and success criteria

## Summary

**Context:** The weather workflow chains `fetchWeather` and `planActivities` to produce activity plans from Open-Meteo data.

**Issue:** The workflow does not validate external API responses or the LLM-generated activity plan before proceeding, so malformed inputs and outputs can pass through without a clear failure state.

**Impact:** Incorrect or malformed forecasts can produce misleading activity plans, and formatting drift makes it hard to render consistently.

## Where

`src/mastra/workflows/index.ts` lines 87-186

```typescript
const fetchWeather = createStep({
  ...
  execute: async ({ inputData }) => {
    const geocodingResponse = await fetch(geocodingUrl);
    const geocodingData = (await geocodingResponse.json()) as { ... };
    ...
    const response = await fetch(weatherUrl);
    const data = (await response.json()) as { ... };
    const forecast = { ... };
    return forecast;
  },
});

const planActivities = createStep({
  ...
  execute: async ({ inputData }) => {
    const response = await agent.stream([...]);
    ...
    return { activities: activitiesText };
  },
});
```

## Evidence

- No validation of `geocodingData` fields beyond `results?.[0]`.
- No checks that `temperature_2m` or `precipitation_probability` arrays are non-empty.
- The activity plan returns an unstructured string without verifying required sections or emoji headers.

## Recommendation

Add deterministic validation gates between steps:

1. Validate geocoding/forecast responses against a schema with required fields and non-empty arrays.
2. Enforce a structured activity plan output (e.g., JSON schema or parser) and fail the step if required sections are missing.
3. Define explicit success/failure criteria so the workflow can stop early or retry.

**Decision needed:**
- Option A: Convert `planActivities` to structured JSON output and render to markdown downstream.
- Option B: Keep markdown output but implement a parser/validator that checks for required sections and bullet structure.
