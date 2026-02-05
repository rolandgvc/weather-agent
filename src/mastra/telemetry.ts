import { trace } from "@opentelemetry/api";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { IntrospectionSpanProcessor } from "@introspection-sdk/introspection-node";

const SERVICE_NAME = "weather-assistant";
let provider: NodeTracerProvider | null = null;

export const tracer = trace.getTracer(SERVICE_NAME);

export const initTelemetry = () => {
  if (provider) {
    return;
  }

  if (!process.env.INTROSPECTION_TOKEN) {
    console.warn("INTROSPECTION_TOKEN not set; skipping Introspection telemetry.");
    return;
  }

  const processor = new IntrospectionSpanProcessor({
    serviceName: SERVICE_NAME,
  });

  provider = new NodeTracerProvider({
    resource: resourceFromAttributes({
      "service.name": SERVICE_NAME,
    }),
    spanProcessors: [processor],
  });

  provider.register();

  process.on("beforeExit", () => {
    provider
      ?.shutdown()
      .catch((error) => console.error("Failed to shut down telemetry", error));
  });
};
