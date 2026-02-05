import { IntrospectionSpanProcessor } from "@introspection-sdk/introspection-node";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";

const serviceName = "weather-qa-agent";

if (!process.env.AI_SDK_TELEMETRY) {
  process.env.AI_SDK_TELEMETRY = "true";
}

const introspectionProcessor = new IntrospectionSpanProcessor({
  token: process.env.INTROSPECTION_TOKEN,
  serviceName,
});

const tracerProvider = new NodeTracerProvider({
  resource: resourceFromAttributes({
    "service.name": serviceName,
  }),
  spanProcessors: [introspectionProcessor],
});

tracerProvider.register();
