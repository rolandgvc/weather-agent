# Observability Instrumentation Guide

## Language & Framework Detected

**Language**: TypeScript/Node.js  
**Framework**: Mastra Framework (@mastra/core) with OpenAI integration (@ai-sdk/openai)  
**Model**: GPT-4o  

The weather-agent project uses:
- Mastra agents for AI-powered weather queries
- Mastra workflows for multi-step orchestration (fetch weather → plan activities)
- OpenAI GPT-4o for natural language generation

## Recommended Integration

**Pattern E: IntrospectionClient (Node.js)**

This pattern is ideal because:
1. Server-side Node.js application with explicit workflow steps
2. Custom Mastra framework integration (no built-in OpenTelemetry)
3. Need to track feedback on activity recommendations
4. Allows fine-grained control over tracking context
5. No breaking changes to existing codebase

## Implementation Steps

### 1. Install the SDK

```bash
pnpm add @introspection-sdk/introspection-node
```

Or with npm:
```bash
npm install @introspection-sdk/introspection-node
```

### 2. Set Environment Variables

Add to `.env`:
```bash
INTROSPECTION_TOKEN=intro_xxx
```

### 3. Add Integration Code

Create `src/lib/observability.ts`:

```typescript
import { IntrospectionClient } from "@introspection-sdk/introspection-node";

let client: IntrospectionClient | null = null;

export function initializeObservability(): IntrospectionClient {
  if (!client) {
    client = new IntrospectionClient({
      token: process.env.INTROSPECTION_TOKEN,
    });
  }
  return client;
}

export function getIntrospectionClient(): IntrospectionClient {
  if (!client) {
    throw new Error("Introspection client not initialized. Call initializeObservability() first.");
  }
  return client;
}

export async function shutdownObservability(): Promise<void> {
  if (client) {
    await client.shutdown();
    client = null;
  }
}
```

Update `src/mastra/index.ts` to initialize on startup:

```typescript
import { initializeObservability, shutdownObservability } from '../lib/observability';

// Initialize observability
if (process.env.INTROSPECTION_TOKEN) {
  initializeObservability();
}

export const mastra = new Mastra({
  // ... existing config
});

// Graceful shutdown
process.on('SIGINT', async () => {
  await shutdownObservability();
  process.exit(0);
});
```

Update `src/mastra/workflows/index.ts` to add tracking context:

```typescript
import { IntrospectionClient } from "@introspection-sdk/introspection-node";

const introspectionClient = new IntrospectionClient({
  token: process.env.INTROSPECTION_TOKEN || "",
});

const planActivities = createStep({
  id: 'plan-activities',
  description: 'Suggests activities based on weather conditions',
  inputSchema: forecastSchema,
  outputSchema: z.object({
    activities: z.string(),
  }),
  execute: async ({ inputData }) => {
    const forecast = inputData;

    if (!forecast) {
      throw new Error('Forecast data not found');
    }

    const prompt = `Based on the following weather forecast for ${forecast.location}, suggest appropriate activities:
      ${JSON.stringify(forecast, null, 2)}
    `;

    // Track workflow step with context
    await introspectionClient.withBaggage(
      {
        step: 'plan-activities',
        location: forecast.location,
        date: forecast.date,
        temperature: `${forecast.minTemp}°C - ${forecast.maxTemp}°C`,
      },
      async () => {
        const response = await agent.stream([
          {
            role: 'user',
            content: prompt,
          },
        ]);

        let activitiesText = '';

        for await (const chunk of response.textStream) {
          process.stdout.write(chunk);
          activitiesText += chunk;
        }

        return {
          activities: activitiesText,
        };
      }
    );

    // Return activities
    return {
      activities: activitiesText,
    };
  },
});
```

### 4. Verify Integration

1. **Build**:
   ```bash
   npm run build
   ```

2. **Run with test token**:
   ```bash
   export INTROSPECTION_TOKEN=intro_test
   npm run dev
   ```

3. **Check for errors** during initialization

4. **Monitor Introspection dashboard** for:
   - Workflow execution records
   - Baggage context capture
   - Performance metrics

## Files to Modify

- `package.json` - Add SDK dependency
- `src/lib/observability.ts` - Create observability utilities (NEW FILE)
- `src/mastra/index.ts` - Initialize and shutdown client
- `src/mastra/workflows/index.ts` - Add tracking context
- `.env` - Add INTROSPECTION_TOKEN

## Next Steps

1. Get `INTROSPECTION_TOKEN` from Introspection dashboard
2. Set token in `.env` and deployment environments
3. Deploy and monitor workflow execution
4. Iterate on tracked context based on observability needs
5. Consider adding user feedback tracking if feedback mechanism exists

---

**SDK Documentation**: https://github.com/nuraline-ai/introspection-sdk  
**Mastra Docs**: https://docs.mastra.ai
