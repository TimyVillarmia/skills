# Observability & Diagnostics

Use this reference when configuring telemetry, metrics, logging, health probes, or sensitive data protection.

## Core Observability Decisions

| When designing | Do (Recommended) | Never (Anti-pattern) | Verify (How to validate) |
|---|---|---|---|
| **Distributed Tracing** | Instrument domain boundaries with `ActivitySource("MyCompany.Orders")` and export via OpenTelemetry OTLP | Rely on ambient HTTP headers manually or create un-parented activities | Trace displays in Jaeger/Aspire/OTel collector with connected span hierarchy |
| **Operational Metrics** | Track throughput, rates, and durations with `Meter` (`Counter<T>`, `Histogram<T>`, `UpDownCounter<T>`) | Parse unstructured text logs to extract operational numbers | Metrics visible on `/metrics` endpoint or exported OTLP collector |
| **Structured Logging** | Use compile-time `[LoggerMessage]` source generator with named placeholders | Use string interpolation (`$"User {id}"`) or un-templated strings in log calls | Log events emit structured JSON attributes without string allocations |
| **Health Checks** | Distinguish liveness (`/healthz/live`) from readiness (`/healthz/ready`) using a coarse JSON writer and `.AllowAnonymous()` | Put deep database queries inside liveness probes (causes restart cascade) | Probes return 200 OK when healthy and 503 Service Unavailable when failing |
| **Sensitive Data** | Redact PII, tokens, and credentials using `Microsoft.Extensions.Compliance.Redaction` + `Microsoft.Extensions.Telemetry` | Log raw request/response payloads containing passwords or auth headers | Log outputs erase sensitive parameters (`ErasingRedactor` outputs `""`; use `HmacRedactor` or a custom redactor for correlation/tokens) |

---

## OpenTelemetry Tracing & Metrics

When `Aspire.ServiceDefaults` is present, call `builder.AddServiceDefaults()` and `app.MapDefaultEndpoints()` rather than duplicating OpenTelemetry, health-check, and resilience wiring. Otherwise, configure tracing and metrics through framework-provided builder extensions (`Microsoft.Extensions.Hosting` / OpenTelemetry). In .NET 11, ASP.NET Core natively emits OpenTelemetry HTTP semantic-convention attributes on `Microsoft.AspNetCore` activities (`AddSource("Microsoft.AspNetCore")` works without `OpenTelemetry.Instrumentation.AspNetCore`), `MemoryCache` emits built-in OpenTelemetry metrics, `HttpClient` high-cardinality metrics use observable counters, and `Microsoft.Extensions.Diagnostics` supports declarative `Activity` tracing rules:

```csharp
builder.Services.AddOpenTelemetry()
    .WithTracing(tracing => tracing
        .AddSource("OrderService")
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddOtlpExporter())
    .WithMetrics(metrics => metrics
        .AddMeter("OrderService")
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddRuntimeInstrumentation()
        .AddOtlpExporter());
```

### Emitting Domain Activities and Metrics

```csharp
public static class OrderTelemetry
{
    private static readonly ActivitySource Source = new("OrderService");
    private static readonly Meter Meter = new("OrderService");
    private static readonly Counter<long> OrdersCreatedCounter = Meter.CreateCounter<long>("orders.created");

    public static Activity? StartOrderCreation(string customerId)
    {
        var activity = Source.StartActivity("CreateOrder", ActivityKind.Internal);
        activity?.SetTag("customer.id", customerId);
        OrdersCreatedCounter.Add(1);
        return activity;
    }
}
```

---

## High-Performance Logging with `[LoggerMessage]`

Avoid runtime string formatting allocations on frequently called execution paths:

```csharp
public static partial class LogMessages
{
    [LoggerMessage(
        EventId = 1001,
        Level = LogLevel.Information,
        Message = "Order {OrderId} created for customer {CustomerId} with total {TotalAmount} {Currency}")]
    public static partial void OrderCreated(
        ILogger logger, Guid orderId, string customerId, decimal totalAmount, string currency);

    [LoggerMessage(
        EventId = 1002,
        Level = LogLevel.Warning,
        Message = "Order {OrderId} failed payment processing: {ErrorCode}")]
    public static partial void PaymentFailed(
        ILogger logger, Guid orderId, string errorCode, Exception? ex);
}
```

---

## Health Checks: Liveness vs Readiness

Configure separate probes for Kubernetes and container runtimes. Never query external dependencies in liveness probes; doing so causes cascading pod restarts and cluster instability when a downstream dependency experiences transient latency. Query external dependencies in readiness probes instead.

```csharp
// Requires Microsoft.Extensions.Diagnostics.HealthChecks.EntityFrameworkCore (or AspNetCore.HealthChecks.NpgSql for raw Npgsql)
builder.Services.AddHealthChecks()
    .AddCheck("self", () => HealthCheckResult.Healthy(), tags: ["live"])
    .AddDbContextCheck<AppDbContext>(tags: ["ready"]);

app.MapHealthChecks("/healthz/live", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("live"),
    ResponseWriter = WriteJsonResponse
}).AllowAnonymous();

app.MapHealthChecks("/healthz/ready", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("ready"),
    ResponseWriter = WriteJsonResponse
}).AllowAnonymous();
```

### Coarse Public Health Probe
Public orchestrator probes (`/healthz/live`, `/healthz/ready`) should emit only the aggregate status (and allow anonymous access so `FallbackPolicy` does not return `401`). Keep per-check names, descriptions, data, and exception details in protected telemetry; descriptions can contain the same secrets as exception messages.

```csharp
private static Task WriteJsonResponse(HttpContext context, HealthReport report)
{
    context.Response.ContentType = "application/json";
    return context.Response.WriteAsync($$"""{"status":"{{report.Status}}"}""");
}
```

---

## Data Redaction & Compliance

Never embed PII (emails, names, IP addresses, raw tokens) in span names, metric tags, or unredacted log templates, and never put unbounded high-cardinality IDs in metric tags (`Meter`).

Use `Microsoft.Extensions.Compliance.Redaction` paired with `Microsoft.Extensions.Telemetry` (which provides `builder.Logging.EnableRedaction()`) to ensure credentials, tokens, and PII never reach log aggregators. Note that `ErasingRedactor` replaces values with `string.Empty` (`""`).

To redact data, you must both configure the redactor **and classify the logging parameters**:

```csharp
// 1. Define taxonomy and classification attribute
public static class DataTaxonomy
{
    public static DataClassification SensitiveData => new("Security", "Sensitive");
}

[AttributeUsage(AttributeTargets.Parameter | AttributeTargets.Property)]
public sealed class SensitiveDataAttribute : DataClassificationAttribute
{
    public SensitiveDataAttribute() : base(DataTaxonomy.SensitiveData) { }
}

// 2. Classify parameters in high-performance logging source generator
public static partial class LogMessages
{
    [LoggerMessage(EventId = 1002, Level = LogLevel.Information, Message = "Auth token issued for user {UserId}: {Token}")]
    public static partial void TokenIssued(
        ILogger logger,
        Guid userId,
        [SensitiveData] string token); // Redacted automatically in emitted log
}

// 3. Register redactor in Program.cs
builder.Logging.EnableRedaction();
builder.Services.AddRedaction(options =>
{
    options.SetRedactor<ErasingRedactor>(new DataClassificationSet(DataTaxonomy.SensitiveData));
});
```

---

## Container & Runtime Defaults

- **Non-root and port `8080`:** .NET 8+ official container images run as a non-root user (`APP_UID`) listening on port `8080` by default. Do not revert to `USER root` or privileged port `80` without an explicit requirement.
- **SDK-native container publishing:** Prefer `dotnet publish /t:PublishContainer` before authoring and maintaining a custom `Dockerfile`.
- **Probes & graceful shutdown:** Expose `/healthz/live` and `/healthz/ready` as shown in [Health Checks: Liveness vs Readiness](#health-checks-liveness-vs-readiness) above, and configure `HostOptions.ShutdownTimeout` + `stoppingToken` propagation per [Hosted & Background Services](hosted-services.md#graceful-shutdown-configuration).
