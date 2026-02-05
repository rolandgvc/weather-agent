import { Mastra } from '@mastra/core/mastra';
import { PinoLogger } from '@mastra/loggers';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { IntrospectionSpanProcessor } from '@introspection-sdk/introspection-node';
import { weatherWorkflow } from './workflows';
import { weatherAgent } from './agents';

const SERVICE_NAME = 'weather-assistant-agent';

const tracerProvider = new NodeTracerProvider({
  resource: resourceFromAttributes({
    'service.name': SERVICE_NAME,
  }),
});

tracerProvider.addSpanProcessor(
  new IntrospectionSpanProcessor({
    token: process.env.INTROSPECTION_TOKEN,
    serviceName: SERVICE_NAME,
  }),
);

tracerProvider.register();

const shutdownTracing = async () => {
  await tracerProvider.shutdown();
};

process.once('SIGINT', shutdownTracing);
process.once('SIGTERM', shutdownTracing);

export const mastra = new Mastra({
  workflows: { weatherWorkflow },
  agents: { weatherAgent },
  logger: new PinoLogger({
    name: 'Mastra',
    level: 'info',
  }),
});
