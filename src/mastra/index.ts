import { IntrospectionSpanProcessor } from '@introspection-sdk/introspection-node';
import { Mastra } from '@mastra/core/mastra';
import { PinoLogger } from '@mastra/loggers';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { weatherWorkflow } from './workflows';
import { weatherAgent } from './agents';

const serviceName = 'weather-assistant';

const introspectionProcessor = new IntrospectionSpanProcessor({
  token: process.env.INTROSPECTION_TOKEN,
  serviceName,
});

const tracerProvider = new NodeTracerProvider({
  resource: resourceFromAttributes({
    'service.name': serviceName,
  }),
  spanProcessors: [introspectionProcessor],
});

tracerProvider.register();

export const mastra = new Mastra({
  workflows: { weatherWorkflow },
  agents: { weatherAgent },
  logger: new PinoLogger({
    name: 'Mastra',
    level: 'info',
  }),
});
