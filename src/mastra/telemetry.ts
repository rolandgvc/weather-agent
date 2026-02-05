import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { IntrospectionSpanProcessor } from "@introspection-sdk/introspection-node";

const serviceName =
  process.env.INTROSPECTION_SERVICE_NAME ?? "weather-activity-planner";

const introspectionProcessor = new IntrospectionSpanProcessor({
  serviceName,
});

const provider = new NodeTracerProvider({
  resource: resourceFromAttributes({
    "service.name": serviceName,
  }),
  spanProcessors: [introspectionProcessor],
});

provider.register();

export { provider, introspectionProcessor };
