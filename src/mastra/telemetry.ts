import { IntrospectionSpanProcessor } from "@introspection-sdk/introspection-node";
import { trace } from "@opentelemetry/api";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { SemanticResourceAttributes } from "@opentelemetry/semantic-conventions";

const SERVICE_NAME = "weather-assistant";

let isInitialized = false;

export const tracer = trace.getTracer(SERVICE_NAME);

export const initializeTelemetry = () => {
  if (isInitialized) {
    return;
  }

  const provider = new NodeTracerProvider({
    resource: resourceFromAttributes({
      [SemanticResourceAttributes.SERVICE_NAME]: SERVICE_NAME,
    }),
  });

  provider.addSpanProcessor(
    new IntrospectionSpanProcessor({
      token: process.env.INTROSPECTION_TOKEN,
      serviceName: SERVICE_NAME,
    })
  );

  provider.register();
  isInitialized = true;
};
