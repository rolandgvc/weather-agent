import { Mastra } from '@mastra/core/mastra';
import { PinoLogger } from '@mastra/loggers';
import { Observability } from '@mastra/observability';
import { OtelExporter } from '@mastra/otel-exporter';
import { weatherWorkflow } from './workflows';
import { weatherAgent } from './agents';

const baseUrl = process.env.INTROSPECTION_BASE_URL || 'https://otel.introspection.dev';
const endpoint = `${baseUrl.replace(/\/$/, '')}/v1/traces`;

const observability = new Observability({
  configs: {
    otel: {
      serviceName: 'weather-agent',
      exporters: [
        new OtelExporter({
          provider: {
            custom: {
              endpoint,
              protocol: 'http/protobuf',
              headers: {
                Authorization: `Bearer ${process.env.INTROSPECTION_TOKEN}`,
              },
            },
          },
        }),
      ],
    },
  },
});

export const mastra = new Mastra({
  workflows: { weatherWorkflow },
  agents: { weatherAgent },
  logger: new PinoLogger({
    name: 'Mastra',
    level: 'info',
  }),
  observability,
});
