import {
  context,
  propagation,
  SpanKind,
  SpanStatusCode,
  trace,
  type Context,
  type Span,
} from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchSpanProcessor, NodeTracerProvider } from "@opentelemetry/sdk-trace-node";

export { SpanKind };

/**
 * Send this process's spans to a collector (Jaeger, in local development).
 * If nothing is listening the spans are dropped quietly, so tracing never
 * stops a service from working. Returns a function that flushes and stops.
 */
export function startTracing(serviceName: string): () => Promise<void> {
  if (process.env.OTEL_SDK_DISABLED === "true") return async () => {};
  const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? "http://localhost:4318";
  const provider = new NodeTracerProvider({
    resource: resourceFromAttributes({ "service.name": serviceName }),
    spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }))],
  });
  // Also installs W3C trace-context propagation and async context tracking.
  provider.register();
  return () => provider.shutdown();
}

/**
 * Run `work` inside a span. Anything it awaits, publishes or logs is tied to
 * the same trace. A thrown error is recorded on the span and rethrown.
 */
export function withSpan<T>(
  name: string,
  options: { kind?: SpanKind; parent?: Context; attributes?: Record<string, string | number> },
  work: (span: Span) => Promise<T>,
): Promise<T> {
  return trace
    .getTracer("britain-power")
    .startActiveSpan(
      name,
      { kind: options.kind, attributes: options.attributes },
      options.parent ?? context.active(),
      async (span) => {
        try {
          return await work(span);
        } catch (error) {
          span.recordException(error instanceof Error ? error : String(error));
          span.setStatus({ code: SpanStatusCode.ERROR, message: String(error) });
          throw error;
        } finally {
          span.end();
        }
      },
    );
}

/** Headers that carry the current trace to whoever receives the message. */
export function traceHeaders(): Record<string, string> {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  return carrier;
}

/** The trace a received message or request belongs to, read from its headers. */
export function traceFrom(header: (name: string) => string | undefined): Context {
  const carrier: Record<string, string> = {};
  for (const name of propagation.fields()) {
    const value = header(name);
    if (value) carrier[name] = value;
  }
  return propagation.extract(context.active(), carrier);
}

export const currentTraceId = (): string | undefined => trace.getActiveSpan()?.spanContext().traceId;
