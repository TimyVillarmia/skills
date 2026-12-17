# API Engineering

Use this reference when a .NET application exposes or consumes HTTP APIs. For framework API details beyond the contracts and footguns below, use the **Live docs lookup** tools in `SKILL.md`.

## API shape & Minimal APIs

Strictly Minimal APIs — do not use MVC Controllers (`ControllerBase`, `[ApiController]`, `AddControllers()`, or `MapControllers()`). Use static `MapGroup` extensions on `IEndpointRouteBuilder` with `TypedResults` or `IResult` + `.Produces(...)`.

Project EF persistence entities to explicit `sealed record` DTOs (`CA1852` + immutability) rather than exposing entities directly, serialize API enums as strings (`JsonStringEnumConverter`, or `JsonStringEnumConverter<TEnum>` for Native AOT) unless integer serialization is requested, and map HTTP status codes to externally observable HTTP semantics rather than internal exception type names.

For .NET 11 / C# 15 Minimal APIs:
- **`TypedResults` (`Results<Ok<T>, NotFound, ...>`):** Default for endpoints with 2–3 direct outcomes; the declared return type drives OpenAPI schema inference and direct delegate unit testing.
- **C# 15 `union` handler returns + `TypedResults`:** For vertical slices with distinct domain outcomes where compile-time exhaustiveness is valuable, return a C# 15 `union` from the handler (e.g., `public union CreateOrderResult(OrderResponse, ConflictError, NotFoundError);`) and map it with an exhaustive `switch` expression to `TypedResults`.
- **`Result` / `ErrorOr<T>` + `.ToIResult()`:** For domain-heavy endpoints sharing uniform failure modes across many endpoints (`NotFound`, `Validation`, `Conflict`, `Forbidden`), return `IResult` via a shared `.ToIResult()` mapper (calling `TypedResults.*` internally for consistent `ProblemDetails`) and attach explicit `.Produces<T>(...)` / `.ProducesProblem(...)` metadata.
- **C# union types in JSON bodies (.NET 11):** C# `union` types work in JSON request/response bodies (Minimal APIs and SignalR's `JsonHubProtocol`) and emit OpenAPI `anyOf` schemas without `$type` discriminators (use `[JsonUnion]` if cases share a JSON shape); union types are not supported for route, query, header, or form binding.
- **Endpoint filters & short-circuiting (.NET 11):** Endpoint filters now run even when parameter binding fails (reading `HttpContext.Response.StatusCode == 400`; set `RouteHandlerOptions.ThrowOnBadRequest = false` in `Development` to observe `400` instead of `BadHttpRequestException`). Use `[ShortCircuit]` (or `.ShortCircuit()`) on health/static endpoints to bypass middleware after routing.
- **Thin endpoint handlers:** Keep endpoint handlers thin and delegate business logic, queries, and authorization decisions to handlers/services.

### Endpoint and Route Group Organization

Organize endpoints into static classes with native `MapGroup` extension methods on `IEndpointRouteBuilder`, wired through a single `MapApiEndpoints()` hub so `Program.cs` stays one line, reflection scanning is avoided, and Native AOT + cascading authorization/filters work cleanly:

```csharp
// Endpoints/EndpointRegistration.cs
public static class EndpointRegistration
{
    public static IEndpointRouteBuilder MapApiEndpoints(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup("/api")
            .RequireAuthorization();

        api.MapUserEndpoints();
        return app;
    }
}

// Program.cs
app.MapApiEndpoints();
```

## ProblemDetails and Error Handling Pipeline

Use RFC 9457 `ProblemDetails` + `IExceptionHandler` + `UseStatusCodePages()` rather than catching unexpected exceptions in endpoints:

```csharp
builder.Services.AddProblemDetails(options =>
{
    options.CustomizeProblemDetails = ctx =>
    {
        ctx.ProblemDetails.Instance = $"{ctx.HttpContext.Request.Method} {ctx.HttpContext.Request.Path}";
        ctx.ProblemDetails.Extensions["traceId"] = Activity.Current?.Id ?? ctx.HttpContext.TraceIdentifier;
    };
});

builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

app.UseExceptionHandler(); // Invokes registered IExceptionHandler chain
app.UseStatusCodePages(); // Emits ProblemDetails for non-exception 4xx/5xx status codes
```

In `GlobalExceptionHandler` (`IExceptionHandler`), inject `IHostEnvironment`: map known client exceptions (such as `BadHttpRequestException`) to their 4xx status with `LogWarning`, default unexpected exceptions to `500` with `LogError`, return detailed exception text only when `environment.IsDevelopment()`, and write via `IProblemDetailsService.TryWriteAsync(...)`.

> [!NOTE]
> **.NET 10+ diagnostic suppression:** When `IExceptionHandler.TryHandleAsync` returns `true`, ASP.NET Core suppresses framework unhandled-exception logs/metrics by default. Configure `app.UseExceptionHandler(new ExceptionHandlerOptions { SuppressDiagnosticsCallback = ctx => false })` if downstream telemetry or alerts rely on middleware diagnostics.

---

## Middleware Pipeline and Custom Middleware

Keep middleware registration in deliberate order:

```csharp
app.UseForwardedHeaders();    // 1. Resolve scheme/host/RemoteIpAddress from trusted proxies first
app.UseExceptionHandler();    // 2. Wrap downstream failures in ProblemDetails
app.UseStatusCodePages();
// 3. UseHsts() / UseHttpsRedirection() only when TLS terminates at Kestrel (skip inside HTTP-only containers)
app.UseRouting();             // 4. Explicit only if middleware runs before route matching (implicit in WebApplication)
app.UseRequestTimeouts();     // 5. After UseRouting so endpoint timeout metadata resolves
app.UseCors();                // 6. Before auth/rate-limiting/caching so preflight & error responses carry CORS headers
app.UseAuthentication();      // 7. Establish caller identity
app.UseRateLimiter();         // 8. After ForwardedHeaders + Authentication (per-user/IP); before Authorization
app.UseAuthorization();       // 9. Enforce policies
app.UseOutputCache();         // 10. After Cors + Auth/Authz
app.UseAntiforgery();         // 11. After Auth/Authz, before endpoints
// 12. Custom middleware, then endpoints (MapGroup / MapApiEndpoints)
```

- **Convention-based vs `IMiddleware`:** Convention-based middleware (`RequestDelegate next` in constructor) is instantiated as a **Singleton**—inject scoped dependencies into `InvokeAsync(HttpContext, ...)` rather than the constructor to avoid captive dependencies. Prefer factory-based **`IMiddleware`** (`builder.Services.AddScoped<T>()`) when scoped constructor injection is needed.
- **Route-scoped cross-cutting logic:** Prefer Minimal API **`IEndpointFilter`** over global middleware when behavior applies only to specific endpoints or `MapGroup`s.

---

## API Versioning

Use `Asp.Versioning.Http` + `Asp.Versioning.OpenApi` for Minimal API versioning and .NET 11 built-in OpenAPI integration (add via `dotnet add package Asp.Versioning.Http` and `dotnet add package Asp.Versioning.OpenApi`):

```csharp
builder.Services.AddApiVersioning(options =>
{
    options.DefaultApiVersion = new ApiVersion(1, 0);
    options.AssumeDefaultVersionWhenUnspecified = true;
    options.ReportApiVersions = true;
}).AddApiExplorer(options =>
{
    options.GroupNameFormat = "'v'VVV";
    options.SubstituteApiVersionInUrl = true;
}).AddOpenApi();

var app = builder.Build();
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().WithDocumentPerVersion();
}
```

Prefer additive-only DTO changes. When retiring an endpoint or version, emit RFC 9745 `Deprecation` (`@` + Unix epoch timestamp), RFC 8594 `Sunset` (`DateTimeOffset.ToString("r", CultureInfo.InvariantCulture)`), and a `Link` header (`rel="sunset"`).

---

## Validation

For .NET 11, enable built-in Minimal API source-generated DataAnnotations validation via `builder.Services.AddValidation()` (short-circuits invalid requests with `400 Bad Request` `ProblemDetails`; opt out per endpoint with `.DisableValidation()`). In .NET 11, `AddValidation()` supports asynchronous validation (`AsyncValidationAttribute`, `IAsyncValidatableObject`, run concurrently) and built-in localization when paired with `builder.Services.AddLocalization()`. Preserve FluentValidation if the repo already uses it.

**`.NET 11` `AddValidation()` gotchas:**
- **Separate DTO assemblies:** Source generation only scans the assembly calling `AddValidation()`. In separate `Contracts`/`Application` libraries, annotate root DTOs with `[ValidatableType]` (`Microsoft.Extensions.Validation`, `AttributeTargets.Class`) and expose/call `services.AddValidation()` from that assembly.
- **Value types:** `[Required]` on non-nullable value types (`int`, `Guid`) still allows default `0` / `Guid.Empty`; use nullable `int?` + `[Required]`, `[Range]`, or `[JsonRequired]`.
- **JSON strictness & SSE (.NET 11):** Preserve existing JSON deserialization leniency on brownfield APIs unless already strict or requested (tightening case sensitivity, `UnmappedMemberHandling.Disallow`, or number reading can break existing clients). On greenfield or security-sensitive inputs, set `JsonSerializerOptions.AllowDuplicateProperties = false` to prevent JSON property smuggling, and use native `TypedResults.ServerSentEvents(...)` (with `SseItem<T>` for OpenAPI 3.2 `itemSchema`) for SSE streams.

Enforce validation and authorization server-side; treat client-side validation as UX only.

## File uploads, streaming, and request size limits

`IFormFile` buffers payloads larger than 64 KB to memory or temp disk, risking memory or disk exhaustion on large uploads.

- **Small files only (`IFormFile`):** Acceptable for small bounded payloads when explicit size limits are enforced.
- **Large files:** Stream multipart payloads directly via `MultipartReader` (`Microsoft.AspNetCore.WebUtilities`) without buffering the whole file, or offload uploads to object storage using short-lived presigned URLs.
- **Minimal API antiforgery trap:** In ASP.NET Core 8+, Minimal API endpoints binding `IFormFile` or `IFormFileCollection` automatically enforce antiforgery validation and reject stateless Bearer-token requests with `400 Bad Request` unless `.DisableAntiforgery()` is chained.
- **Co-located request size limits:** Enforce tight bounds at Kestrel (`options.Limits.MaxRequestBodySize`), endpoint (`.WithMetadata(new RequestSizeLimitAttribute(...))` / `[RequestSizeLimit(...)]`), and form (`FormOptions.MultipartBodyLengthLimit`) levels.
- **Untrusted upload hygiene:** Generate storage keys with `Path.GetRandomFileName()` and validate allow-listed extensions plus file magic bytes instead of trusting `FileName` or `ContentType`.

## OpenAPI and Interactive Documentation

- **Built-in OpenAPI (`Microsoft.AspNetCore.OpenApi`):** Use `builder.Services.AddOpenApi()` and `app.MapOpenApi()` (not deprecated `.WithOpenApi()` / `ASPDEPR002`). In ASP.NET Core 11, `Microsoft.OpenApi` is upgraded to 3.x (source-breaking for custom transformers) and `AddOpenApi()` defaults to **OpenAPI 3.2** (`OpenApiSpecVersion.OpenApi3_2`; set `options.OpenApiVersion = OpenApiSpecVersion.OpenApi3_1` if downstream client generators require 3.1).
- **.NET 11 OpenAPI fidelity:** Binary file responses (`FileContentResult`, `FileStreamResult`, `FileContentHttpResult`, `FileStreamHttpResult`) map to `type: string, format: binary`; multiple `.Produces(...)` calls per status code are preserved; `[Obsolete]` automatically emits `deprecated: true`; HTTP `QUERY` is supported; `SseItem<T>` emits OpenAPI 3.2 `itemSchema`; and `<OpenApiGenerationEnvironment>Development</OpenApiGenerationEnvironment>` configures build-time document generation.
- **XML doc comments (.NET 10+):** Enable `<GenerateDocumentationFile>true</GenerateDocumentationFile>` and add `<summary>` XML comments to API DTOs so descriptions flow into `/openapi/v1.json` automatically without noisy `.WithDescription(...)` chains.
- **Untyped `IResult` endpoints and OpenAPI schemas:** When an endpoint returns `IResult` (instead of `Results<...>` / `TypedResults`), `Microsoft.AspNetCore.OpenApi` cannot infer response schemas and emits empty/`void` responses in `/openapi/v1.json`. Always attach explicit `.Produces<T>(statusCode)`, `.Produces(statusCode, contentType: "text/csv")`, or `.ProducesProblem(statusCode)` metadata so generated clients (Orval, Kiota, NSwag) receive accurate types.
- **`.http` smoke tests (optional):** When adding endpoints, pair them with a `.http` file matching the `launchSettings.json` port (covering happy and error paths).
- **Scalar (`Scalar.AspNetCore`):** Prefer Scalar over legacy Swashbuckle in Development. When a default-deny `FallbackPolicy` is active, chain `.AllowAnonymous()` on both `MapOpenApi()` and `MapScalarApiReference(...)` so docs load in Development without a token:
  ```csharp
  builder.Services.AddOpenApi(options =>
  {
      options.AddDocumentTransformer((document, _, _) =>
      {
          document.Components ??= new();
          document.Components.SecuritySchemes ??= new Dictionary<string, IOpenApiSecurityScheme>();
          document.Components.SecuritySchemes["Bearer"] = new OpenApiSecurityScheme
          {
              Type = SecuritySchemeType.Http,
              Scheme = "bearer",
              BearerFormat = "JWT"
          };
          return Task.CompletedTask;
      });
  });

  if (app.Environment.IsDevelopment())
  {
      app.MapOpenApi().AllowAnonymous();
      app.MapScalarApiReference(options => options.ProxyUrl = null) // Accessible at /scalar/v1
          .AllowAnonymous();
  }
  ```
  - **Disable external proxy:** Scalar's "Try It" client routes requests through `proxy.scalar.com` by default; set `options.ProxyUrl = null` so local URLs and `Authorization` headers never leave the machine.
  - **Security schemes:** Define Bearer/OAuth2 security schemes in `AddOpenApi(options => options.AddDocumentTransformer(...))` rather than Scalar options so Scalar picks them up from the OpenAPI document automatically.

## Pagination, caching, and anti-forgery

- **Pagination:** Bound collection page sizes, apply stable ordering before pagination, allow-list sortable/filterable fields (never bind arbitrary client expressions), and prefer keyset/cursor pagination for large or frequently changing datasets.
- **Caching:** For `HybridCache`, L1/L2 coherence, and `UseOutputCache`, see [Caching](caching.md).
- **Minimal API Anti-Forgery (CSRF):** Call `AddAntiforgery()` and `app.UseAntiforgery()` between `UseAuthentication()`/`UseAuthorization()` and endpoints. `[FromForm]` bindings validate tokens automatically; manual `context.Request.ReadFormAsync()` does **not**—inject `IAntiforgery` and call `await antiforgery.ValidateRequestAsync(context)`. Use `.DisableAntiforgery()` for external webhooks/M2M form posts; do not use MVC `[ValidateAntiForgeryToken]` or non-existent `.RequireAntiforgery()`.

## HTTP Resilience, Reverse Proxy, Idempotency, and Concurrency

For outbound HTTP client resilience, service discovery, Kiota clients, non-HTTP `ResiliencePipeline` policies, timeout budgets, and `Retry-After` handling, see [Resilience & Fault Tolerance](resilience.md).

- **Reverse proxy / BFF / API gateway:** Use `Yarp.ReverseProxy` (YARP) configured in C# or configuration for routing, load balancing, auth forwarding, and transforms instead of Ocelot or hand-rolled proxy middleware.

### Idempotency & Concurrency

- Require an `Idempotency-Key` header for retryable operations that are not naturally idempotent, and do not add blind retries to non-idempotent endpoints.
- Define explicit conflict behavior for concurrent updates (typically `409 Conflict` via optimistic concurrency) rather than silently overwriting newer state.
