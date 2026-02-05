# I-9: Workflow lacks validation gates and success criteria

## Summary

**Context:** The weather workflow fetches forecast data and then generates an activity plan with the LLM.

**Issue:** The workflow casts external API responses without validation and returns LLM output as an unvalidated string. There are no explicit pass/fail criteria or gates before moving between steps.

**Impact:** Invalid API responses (missing arrays, empty results, malformed types) can yield NaN values that propagate to the LLM. Malformed activity plans can be returned without detection, making failures hard to debug and degrading output quality.

## Where

- `src/mastra/workflows/index.ts` lines 87-173

```ts
const geocodingResponse = await fetch(geocodingUrl);
const geocodingData = (await geocodingResponse.json()) as {
  results: { latitude: number; longitude: number; name: string }[];
};
...
const response = await fetch(weatherUrl);
const data = (await response.json()) as {
  current: { time: string; precipitation: number; weathercode: number };
  hourly: { precipitation_probability: number[]; temperature_2m: number[] };
};
...
return { activities: activitiesText };
```

## Evidence

- API responses are cast but never validated; missing `hourly.temperature_2m` produces `Math.max(...undefined)` → `-Infinity` or throws.
- The activity plan is accepted as an arbitrary string, with no check for the required sections (WEATHER SUMMARY, MORNING/AFTERNOON, etc.).
- The workflow does not define success criteria beyond thrown errors.

## Recommendation

Add deterministic validation gates before moving to the next step:

1. **Validate API responses** with Zod parsing and explicit error messages (e.g., `safeParse` with detailed errors).
2. **Guard forecast calculations** by verifying array length and numeric content before computing max/min.
3. **Enforce a structured LLM output** by either:
   - Converting the activity plan to a structured JSON schema (preferred), or
   - Adding section-level validation (regex or parser) that checks all required headers.
4. **Define success/failure criteria** so the workflow can return a controlled error when validations fail.

**Decision needed:**

- Should activity plans be returned as structured JSON (easier validation but requires front-end changes), or remain as formatted text with section validation?
