# Summary
- **Context**: The `weatherAgent` uses OpenAI's GPT-4o model for generating activity recommendations.
- **Issue**: No retry logic for transient API failures (rate limits, timeouts, 5xx errors).
- **Actual vs. expected**: 429/5xx errors fail immediately instead of retrying with exponential backoff.
- **Impact**: Users experience failed requests during traffic spikes or API degradation.

# Current code

```typescript
// src/mastra/agents/index.ts
export const weatherAgent = new Agent({
  name: 'Weather Agent',
  instructions: `...`,
  model: openai('gpt-4o'),  // <-- ISSUE: No retry configuration
  tools: { weatherTool },
});
```

# Example

1. User requests weather for "San Francisco"
2. `fetchWeather` completes successfully
3. `planActivities` calls `agent.stream()`
4. OpenAI returns 429 Rate Limit Exceeded
5. Workflow fails immediately - user sees error

# Recommended fix

1. Create `src/utils/retry.ts` with exponential backoff utility
2. Wrap agent API calls with retry logic
3. Configure retries for status codes: 429, 500, 502, 503, 504
4. Use max 3 retries with 1s initial delay, doubling each attempt
