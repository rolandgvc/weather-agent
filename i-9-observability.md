# Observability Instrumentation Guide

## Language & Framework Detected

**Language**: TypeScript/Node.js
**Framework**: Mastra (`@mastra/core`) - AI agent orchestration framework
**Model Integration**: OpenAI GPT-4o via `@ai-sdk/openai`

### Current Architecture
- Agent-based system with Weather Agent
- Workflow orchestration with step chaining
- PinoLogger for application logging
- No existing observability instrumentation

## Recommended Integration

**Pattern E: IntrospectionClient (Node.js)**

This pattern is ideal for your Mastra-based system because:
1. Mastra uses custom orchestration (not OpenTelemetry)
2. Enables explicit feedback tracking from users
3. Perfect for backend API feedback collection
4. Allows granular control over tracked events
5. Supports rich context (user ID, conversation, agent name)

## Implementation Steps

### 1. Install the SDK

**Node.js/npm:**
```bash
npm install @introspection-sdk/introspection-node
```

**pnpm:**
```bash
pnpm add @introspection-sdk/introspection-node
```

### 2. Set Environment Variables

Create or update `.env`:
```bash
INTROSPECTION_TOKEN="intro_xxx"  # Get this from your Introspection dashboard
```

Update `.env.example`:
```bash
INTROSPECTION_TOKEN=your_token_here
```

### 3. Create SDK Integration Module

Create `src/introspection/client.ts`:

```typescript
import { IntrospectionClient } from "@introspection-sdk/introspection-node";

// Initialize the client with token from environment
export const introspectionClient = new IntrospectionClient({
  token: process.env.INTROSPECTION_TOKEN,
});

// Helper function for tracking weather agent feedback
export async function trackWeatherFeedback(
  userId: string,
  conversationId: string,
  responseId: string,
  sentiment: "thumbs_up" | "thumbs_down",
  comments?: string
) {
  await introspectionClient.withUserId(userId, async () => {
    await introspectionClient.withConversation(conversationId, responseId, async () => {
      introspectionClient.feedback(sentiment, { comments });
    });
  });
}

// Helper function for tracking agent interactions
export async function trackAgentInteraction(
  userId: string,
  agentName: string,
  conversationId: string,
  location: string
) {
  await introspectionClient.withUserId(userId, async () => {
    await introspectionClient.withAgent(agentName, undefined, async () => {
      await introspectionClient.withConversation(conversationId, undefined, async () => {
        introspectionClient.track("Weather Agent Query", {
          agent: agentName,
          location: location,
          timestamp: new Date().toISOString(),
        });
      });
    });
  });
}

// Shutdown handler for graceful cleanup
export async function shutdownIntrospection() {
  await introspectionClient.shutdown();
}
```

### 4. Update Mastra Configuration

Update `src/mastra/index.ts`:

```typescript
import { Mastra } from '@mastra/core/mastra';
import { PinoLogger } from '@mastra/loggers';
import { weatherWorkflow } from './workflows';
import { weatherAgent } from './agents';
import { introspectionClient } from '../introspection/client';

// Log initialization
console.log('Initializing Mastra with Introspection observability...');

export const mastra = new Mastra({
  workflows: { weatherWorkflow },
  agents: { weatherAgent },
  logger: new PinoLogger({
    name: 'Mastra',
    level: 'info',
  }),
});

export { introspectionClient };
```

### 5. Add Feedback Collection Endpoint

Create or update your API endpoint to collect feedback:

```typescript
import { introspectionClient } from '../introspection/client';

export async function handleWeatherFeedback(req: any, res: any) {
  const { userId, conversationId, messageId, sentiment, comments } = req.body;
  
  try {
    await introspectionClient.withUserId(userId, async () => {
      await introspectionClient.withConversation(conversationId, messageId, async () => {
        introspectionClient.feedback(sentiment, { comments });
      });
    });
    res.json({ success: true, message: 'Feedback recorded' });
  } catch (error) {
    console.error('Feedback tracking failed:', error);
    res.status(500).json({ error: 'Failed to track feedback' });
  }
}
```

### 6. Add Graceful Shutdown

In your application startup file, add shutdown handling:

```typescript
import { introspectionClient, shutdownIntrospection } from './introspection/client';

// Handle graceful shutdown
process.on('SIGTERM', async () => {
  console.log('Shutting down...');
  await shutdownIntrospection();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('Shutting down...');
  await shutdownIntrospection();
  process.exit(0);
});
```

## Files to Modify

1. **package.json**
   - Add `@introspection-sdk/introspection-node` to dependencies

2. **.env**
   - Add `INTROSPECTION_TOKEN=intro_xxx`

3. **.env.example**
   - Add `INTROSPECTION_TOKEN=your_token_here`

4. **src/introspection/client.ts** (NEW)
   - Create SDK client instance
   - Export helper functions

5. **src/mastra/index.ts**
   - Import and export introspection client
   - Add initialization logging

6. **Your API endpoints** (when feedback is collected)
   - Call `trackWeatherFeedback()` when users rate responses
   - Call `trackAgentInteraction()` for analytics

## Verify Integration

1. **Check environment variable**:
   ```bash
   echo $INTROSPECTION_TOKEN
   ```

2. **Run application and confirm no errors**:
   ```bash
   npm run dev
   # Should see: "Initializing Mastra with Introspection observability..."
   ```

3. **Test feedback tracking**:
   ```bash
   curl -X POST http://localhost:3000/api/feedback \
     -H "Content-Type: application/json" \
     -d '{
       "userId": "user123",
       "conversationId": "conv456",
       "messageId": "msg789",
       "sentiment": "thumbs_up",
       "comments": "Great weather advice!"
     }'
   ```

4. **View in Introspection Dashboard**:
   - Navigate to your Introspection dashboard
   - Look for feedback events under "Feedback" section
   - Verify user context is properly attached

## Context Helpers Available

All context helpers from the SDK:
- `withUserId(userId, callback)` - Track user context
- `withAgent(agentName, agentId?, callback)` - Track agent context
- `withConversation(conversationId?, responseId?, callback)` - Track conversation
- `withAnonymousId(anonymousId, callback)` - Track anonymous users
- `withBaggage(values, callback)` - Custom metadata

## Environment Configuration

Required:
```bash
INTROSPECTION_TOKEN="intro_xxx"  # From Introspection dashboard
```

Optional:
```bash
INTROSPECTION_BASE_URL="https://api.nuraline.ai"  # Custom endpoint (if needed)
```

## Notes

- SDK automatically handles async batching of events
- Token should never be committed to git (use .env)
- Client instance is reusable across the application
- Shutdown handler ensures pending events are flushed
- No changes needed to existing agent or workflow logic
- Integration is non-invasive and production-ready

## Next Steps

1. Install SDK package with `pnpm add`
2. Add `INTROSPECTION_TOKEN` to `.env` and `.env.example`
3. Create `src/introspection/client.ts` module
4. Update `src/mastra/index.ts` to initialize client
5. Add feedback tracking to your API endpoints
6. Test with sample requests
7. Monitor events in Introspection dashboard
