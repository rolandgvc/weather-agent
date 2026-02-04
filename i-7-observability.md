# Observability Instrumentation Guide

## Language & Framework Detected

- **Language**: TypeScript (Node.js)
- **Framework**: Mastra (agentic framework)
- **AI SDK**: Vercel's `@ai-sdk/openai` (GPT-4o)
- **Architecture**: Multi-agent system with workflows and tools

## Recommended Integration

**Pattern E: IntrospectionClient (Node.js)**

This pattern is recommended because:
- Custom Mastra-based implementation (not standard tracing framework)
- Need for explicit tracking of agent responses and workflow steps
- Ability to collect user feedback on weather suggestions
- Fine-grained control over what gets tracked

## Implementation Steps

### 1. Install the SDK

```bash
pnpm add @introspection-sdk/introspection-node
```

### 2. Set Environment Variables

Add to `.env`:
```bash
OPENAI_API_KEY=sk_...
INTROSPECTION_TOKEN=intro_xxx
```

### 3. Add Integration Code

**src/mastra/index.ts** - Initialize client:
```typescript
import { IntrospectionClient } from '@introspection-sdk/introspection-node';

const introspectionClient = new IntrospectionClient({
  token: process.env.INTROSPECTION_TOKEN,
});

export { introspectionClient };
```

**src/mastra/agents/index.ts** - Track agent responses:
```typescript
import { introspectionClient } from '../index';

export async function runWeatherAgent(userQuery: string, userId?: string) {
  const response = await weatherAgent.generate([
    {
      role: 'user',
      content: userQuery,
    },
  ]);

  if (userId) {
    await introspectionClient.withUserId(userId, async () => {
      introspectionClient.track('Weather Agent Query', {
        query: userQuery,
        response_length: response.text?.length || 0,
      });
    });
  }

  return response;
}
```

**src/mastra/workflows/index.ts** - Track workflow steps:
```typescript
const planActivities = createStep({
  // ... existing config ...
  execute: async ({ inputData }) => {
    introspectionClient.track('Workflow Step Started', {
      step: 'plan-activities',
      location: inputData.location,
    });
    
    // ... existing logic ...
    
    introspectionClient.track('Workflow Step Completed', {
      step: 'plan-activities',
      response_length: activitiesText.length,
    });
  },
});
```

### 4. Verify Integration

1. Run `pnpm dev`
2. Confirm `INTROSPECTION_TOKEN` is set
3. Test a weather query
4. Check Introspection dashboard for traces

## Files to Modify

- `src/mastra/index.ts` - Initialize IntrospectionClient
- `src/mastra/agents/index.ts` - Add tracking for agent responses
- `src/mastra/workflows/index.ts` - Add tracking for workflow steps
- `.env` - Add INTROSPECTION_TOKEN

## Context Helpers

For user feedback collection, use context helpers:

```typescript
await introspectionClient.withUserId(userId, async () => {
  await introspectionClient.withConversation(conversationId, messageId, async () => {
    introspectionClient.feedback('thumbs_up', {
      comments: 'Great weather suggestions!',
    });
  });
});
```

## Expected Outcomes

After integration:
- OpenAI API call tracking
- Workflow execution monitoring
- Performance metrics
- User feedback collection
- Cost tracking for GPT-4o usage
