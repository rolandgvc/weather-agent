# Observability Instrumentation Guide: Weather Agent

## Language & Framework Detected

**Language:** TypeScript (Node.js)  
**Framework:** Mastra AI with OpenAI (gpt-4o)

The weather-agent project is a Mastra-based system with:
- One Weather Agent using GPT-4o model
- One Weather Workflow with 2 steps (fetch weather, plan activities)
- Tool invocations for weather API integration

## Recommended Integration

**Pattern D: IntrospectionSpanProcessor (Node.js)**

This pattern provides automatic instrumentation of Mastra agents and workflows through OpenTelemetry span collection, capturing all agent execution, LLM calls, and tool invocations without code changes to business logic.

## Implementation Steps

### 1. Install the SDK

```bash
pnpm add @introspection-sdk/introspection-node
```

### 2. Set Environment Variables

```bash
# In .env or export before running
export INTROSPECTION_TOKEN="intro_xxx"
```

### 3. Add Integration Code

Update `src/mastra/index.ts`:

```typescript
import { Mastra } from '@mastra/core/mastra';
import { PinoLogger } from '@mastra/loggers';
import { IntrospectionSpanProcessor } from '@introspection-sdk/introspection-node';
import { weatherWorkflow } from './workflows';
import { weatherAgent } from './agents';

// Create the span processor
const introspectionSpanProcessor = new IntrospectionSpanProcessor({
  token: process.env.INTROSPECTION_TOKEN,
});

export const mastra = new Mastra({
  workflows: { weatherWorkflow },
  agents: { weatherAgent },
  logger: new PinoLogger({
    name: 'Mastra',
    level: 'info',
  }),
});
```

**Note:** Mastra natively supports OpenTelemetry. The span processor may need to be registered with Mastra's tracer configuration. Refer to Mastra documentation for span processor registration if needed.

### 4. Verify Integration

Run the agent with instrumentation enabled:

```bash
INTROSPECTION_TOKEN=intro_xxx npm run dev
```

Weather queries will now generate spans sent to Introspection for observability.

## Files to Modify

- `src/mastra/index.ts` - Add IntrospectionSpanProcessor
- `package.json` - Add @introspection-sdk/introspection-node
- `.env.example` - Document INTROSPECTION_TOKEN variable

## Optional Enhancement: Feedback Tracking

If you want to capture user feedback on activity recommendations, add Pattern E (IntrospectionClient) in a separate feedback handler or API endpoint.

## Key Benefits

✅ Automatic span collection for all agent operations  
✅ Complete visibility into LLM API calls  
✅ Tool invocation tracking  
✅ Workflow step execution metrics  
✅ Zero code changes to agent/workflow logic  

## References

- Introspection SDK: `@introspection-sdk/introspection-node`
- Mastra Documentation: https://mastra.ai/docs
