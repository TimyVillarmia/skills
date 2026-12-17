# Architecture

Use this reference when designing or changing application structure, boundaries, dependency direction, or major components.

## Start from requirements

Architecture is a means to satisfy requirements and constraints. Do not choose an architecture because it is fashionable or because a template exists.

Consider business/domain complexity, team ownership, deployment topology, operational requirements, change patterns, integration boundaries, testing needs, performance/scaling, security, and compliance.

Prefer the least complex architecture that preserves the boundaries the system actually needs.

## Architecture decision flow

```text
Is there a real boundary or invariant to protect?
├─ No -> keep the code local and simple.
└─ Yes
   ├─ Is the boundary a business capability/use case?
   │  └─ Consider a vertical slice/module.
   ├─ Does dependency direction/domain isolation matter?
   │  └─ Consider Clean Architecture principles.
   ├─ Do commands and queries materially differ?
   │  └─ Consider CQRS.
   └─ Does deployment/ownership/scaling require separation?
      └─ Consider a service boundary.
```

A pattern is justified by the problem it solves, not by its popularity.

## Pragmatic default & selection matrix

Default to **Single-Project Vertical Slice Architecture (VSA)** with **rich domain entities** and **Light CQRS**, and follow an evolutionary path:

```text
Single-Project VSA (default)
  -> Modular Monolith with VSA inside modules (when multiple bounded contexts/teams emerge)
  -> Separate service (only when independent scaling, deployment, isolation, or ownership requires it)
```

| Architecture | When to pick it | Shape & key guardrails |
|---|---|---|
| **Vertical Slice Architecture** *(Default)* | Most APIs, single-team products, AI-assisted greenfield apps | Single `Web.Api` project, `Domain/` for shared invariants, single-file `Features/<Area>/<Action>.cs` (split to folder only when large), Light CQRS, direct `DbContext`, slice integration tests (`Testcontainers`). |
| **Modular Monolith (VSA inside modules)** | Multi-domain or multi-team apps, or likely future service extraction | Bounded modules with separate `DbContext`/DB schema and VSA inside each module. Prefer logical modules in 1–2 projects enforced via `NetArchTest` + DB-schema tests before splitting into per-module `.csproj` trees. |
| **Lean Clean Architecture** | Existing CA repos, strict compliance/audit isolation, or multiple hosts sharing a dependency-free `Domain` | Keep lean (`Domain`, `Application`, `Infrastructure`, `Api`; feature folders inside `Application`). Never add generic `IRepository<T>` or gratuitous projects. Expect more files touched and higher parallel-agent merge churn than VSA. |
| **Minimal / Single-Node Monolith** | Prototypes, internal utilities, single-VPS + SQLite tools, or file-based apps (`dotnet run app.cs`) | Flat endpoints + direct `DbContext` / simple handlers; promote to VSA once features multiply (for CLI tools, use `System.CommandLine` instead of manual `args[]` parsing). |

**Orthogonal add-ons** (compose with any option above; not competing architectures):
- **Light CQRS:** Built into VSA—commands mutate through domain entities; queries project directly with `.Select(Dto.Project)` (no separate databases or mediator required).
- **Event-Driven + Transactional Outbox:** Add when cross-module or external side effects need reliable delivery ([messaging.md](messaging.md)).
- **Monolith + Background Workers:** Add to offload heavy or async work ([hosted-services.md](hosted-services.md)).

**Do not suggest by default** (preserve if brownfield; escalate only with concrete proof): Microservices, Hexagonal/Ports-and-Adapters ceremony, Full Tactical DDD, Event Sourcing, GraphQL Federation, and 9-Layer N-Tier.

## Vertical Slice Architecture

Vertical slices organize code around business capabilities or use cases rather than horizontal technical layers. Co-locating a feature keeps context local for both humans and AI coding agents (fewer files read/edited per change) and keeps parallel feature work mostly additive—reducing merge conflicts on shared endpoint or repository classes.

Default to a **single-file slice** (`Features/<Area>/<Action>.cs`) containing the Request/Command, Validator, Handler, Response, and Endpoint; split into a folder (`Features/<Area>/<Action>/`) only when a slice outgrows ~150–200 lines:

```text
Domain/
└── Order.cs                       // Rich domain entity & shared business invariants
Features/Orders/
├── CreateOrder.cs                 // Command + Validator + Handler + Response + Endpoint
├── CancelOrder.cs                 // Calls order.Cancel(...) on Domain entity
└── GetOrder.cs                    // Query + .Select(Dto.Project) + Endpoint
```

- **Protect business rules in `Domain/`:** Keep shared invariants on rich domain entities (e.g., `order.Cancel(...)`) rather than duplicating rules across handlers, so VSA does not decay into scattered Transaction Scripts.
- **Test slices against a real DB:** Because handlers inject `DbContext` directly, mocking `DbContext` misses SQL/EF translation bugs. Verify slices with HTTP integration tests using `WebApplicationFactory` + `Testcontainers`.

CQRS fits naturally when commands and queries have materially different behavior, data access, performance, or models. It does not require separate databases or services.

```text
// Direct handler injection (primary default for Minimal APIs):
Command -> Endpoint -> Handler -> Domain / Persistence
Query   -> Endpoint -> Handler / QueryService -> Persistence -> Projection -> DTO

// With in-process mediator (when cross-cutting pipeline behaviors justify it):
Command -> Endpoint -> Mediator -> Pipeline -> Handler -> Domain / Persistence
Query   -> Endpoint -> Mediator -> Pipeline -> Persistence -> Projection -> DTO
```

An in-process mediator is justified when reusable cross-cutting pipeline behaviors (logging, validation, audit, unit of work) across handlers provide concrete value. When those pipeline behaviors are not needed, direct handler injection into the Minimal API endpoint is simpler, faster, and Native AOT friendly.

## Clean Architecture

Clean Architecture is useful when strict compile-time dependency direction and a dependency-free `Domain` assembly are required (e.g., regulated domains or multiple host apps sharing core rules). Its value comes from controlling dependencies and protecting business rules, not from project count.

A lean project layout:
- **`Domain`:** Core business entities, value objects, exceptions, and domain events. Zero external dependencies (no EF Core, no ASP.NET Core).
- **`Application`:** Use cases organized by feature folder (`<Area>/<Action>/`), commands, queries, handlers, DTOs, and narrow interface abstractions. References `Domain`.
- **`Infrastructure`:** EF Core `DbContext`, external API clients, message publishers, file storage. References `Application`.
- **`Api` / `Host`:** Minimal API endpoints, middleware, filters, `Program.cs` wiring. References `Application` and `Infrastructure`.

Avoid layers or pass-through abstractions that contain no meaningful behavior merely to satisfy a diagram. Organizing `Application` into vertical feature slices gives most of VSA's cohesion inside Clean Architecture.

## Modular Monolith

Modular Monolith defines **macro boundaries** (cohesive bounded contexts) while **VSA defines the micro layout inside each module**—the two compose directly.

- **Start logical (1–2 projects):** Group modules by namespace/folder (e.g., `Modules/Catalog/`, `Modules/Ordering/` with `Domain/` and `Features/` inside each) and enforce boundaries via `NetArchTest` + DB-schema checks rather than exploding the solution into dozens of layered `.csproj` files. Split into per-module `.csproj` assemblies (`src/Modules/<Module>/`) only when multi-team ownership or strict compile-time isolation justifies it.
- Each module encapsulates its own data model, `DbContext`, and database schema.
- Modules do NOT reference sibling module internals or query sibling tables directly.
- Cross-module communication happens strictly via:
  1. Strongly typed public contracts/interfaces in an explicit module contracts boundary.
  2. Integration events published and handled asynchronously (in-process or over a message bus/outbox).

## Architecture Conformance & Anti-Drift Audit

Architectures rot through subtle, well-intentioned changes. Audit changes against the project's established architecture:

| Architecture | Conformance Rules & Violations to Flag |
|---|---|
| **Vertical Slice Architecture** | Slices do not reference sibling slice files directly. Shared business invariants live on `Domain/` entities (not duplicated across handlers); shared utilities live in explicit `Common`/`Shared`. |
| **Clean Architecture** | `Domain` must never reference `Infrastructure`, `EntityFrameworkCore`, or `AspNetCore`. `Application` must never reference `Infrastructure` directly (only via interfaces). |
| **Modular Monolith** | A module must never reference sibling internal types or query another module's `DbContext`/tables directly. Enforce type boundaries with `NetArchTest` **and** pair with a DB-schema/SQL boundary test (`NetArchTest` does not inspect raw SQL strings). |
| **Any Architecture** | Circular project references are prohibited. Generic repository wrappers around EF Core are prohibited. |

## Dependency direction

Ask:

- Who owns this behavior?
- Who needs to change together?
- Which dependency is likely to vary?
- Is this boundary protecting a real invariant or merely adding indirection?

Dependencies should point toward stable business rules when isolation is required, while infrastructure remains replaceable where that boundary has real value.

Do not create abstractions solely because a dependency is technically replaceable.

## Repositories and persistence abstractions

EF Core already provides substantial abstraction over database access. Do not introduce a generic repository or unit-of-work wrapper by default.

Good abstraction:

```csharp
public interface IAssetNumberGenerator
{
    Task<string> GenerateAsync(CancellationToken cancellationToken);
}
```

This can represent a meaningful external/business boundary.

Poor abstraction:

```csharp
public interface IRepository<T>
{
    Task<T?> GetAsync(Guid id);
    Task AddAsync(T entity);
    Task SaveAsync();
}
```

If it merely renames `DbSet`, LINQ, and `SaveChangesAsync`, it adds indirection without protecting a useful boundary.

## Mapping

Keep mappings explicit, compile-time verified, and aligned with domain encapsulation.

### Response / Read Mapping
For response DTOs, prefer a static factory method `From` and a reusable EF Core LINQ `Project` expression defined directly on the DTO:

```csharp
public sealed record UserResponse(Guid Id, string Email, string FullName)
{
    // Single instance factory (e.g. after domain operations)
    public static UserResponse From(User user) =>
        new(user.Id, user.Email, user.FullName);

    // Reusable EF Core Projection expression (zero tracking, SQL-translated)
    public static Expression<Func<User, UserResponse>> Project =>
        u => new UserResponse(u.Id, u.Email, u.FullName);
}
```

- `UserResponse.From(user)` provides clean, discoverable single-instance mapping without polluting entity IntelliSense.
- `UserResponse.Project` enables SQL-translated database projection without materializing full tracked entities: `db.Users.Select(UserResponse.Project).ToListAsync(ct)`.

### Request / Write Path
Command/request handlers extract properties from request DTOs and pass them to domain factory methods or constructors (e.g., `User.Create(request.Email, request.FullName, clock)`).

### Automated Mapping
When mapping large models or across multiple architectural layers, prefer compile-time Roslyn source generators such as **Riok.Mapperly**. Avoid runtime reflection-based mappers (such as AutoMapper) which incur startup/memory overhead and fail under Native AOT compilation. Existing projects may use Mapster or AutoMapper; do not replace an established mapper without a concrete reason.

## Dependency Injection, Lifetimes, and Keyed Services

- **Lifetime selection:**
  - `Singleton`: one per application; must be thread-safe. Never inject `Scoped` services (captive dependency) or resolve `IDisposable` `Transient` services from the root container (memory leak until shutdown).
  - `Scoped`: one per HTTP request or explicit `IServiceScopeFactory.CreateAsyncScope()` (e.g., `DbContext`, per-request tenant/user context). In .NET 11, DI scope disposal aggregates multiple disposal exceptions into `AggregateException` rather than surfacing only the first.
  - `Transient`: new instance per resolution; use for lightweight, stateless services.
- **Startup validation & container traps:**
  - `WebApplication.CreateBuilder` enables `ValidateScopes` and `ValidateOnBuild` automatically in `Development`; keep both enabled in integration tests/CI so captive dependencies and missing registrations fail at startup rather than on the first production request.
  - Never call `services.BuildServiceProvider()` inside service registration (`ASP0000` — creates duplicate singletons and leaks disposables).
  - Use `TryAddScoped` / `TryAddSingleton` in shared library/module extensions when callers should be able to override defaults.
- **Keyed Services (.NET 8+):** Use `AddKeyedScoped` / `AddKeyedSingleton` and `[FromKeyedServices("key")]` (or `IServiceProvider.GetRequiredKeyedService<T>(key)` for runtime dispatch) instead of custom strategy dictionaries or `IEnumerable<T>` switching hacks:

```csharp
builder.Services.AddKeyedScoped<IPaymentGateway, StripeGateway>("stripe");
builder.Services.AddKeyedScoped<IPaymentGateway, AdyenGateway>("adyen");

app.MapPost("/payments/stripe", (
    [FromKeyedServices("stripe")] IPaymentGateway gateway) => gateway.ChargeAsync(...));
```

## Options pattern & configuration validation

For options registration, startup validation (`[OptionsValidator]` / `ValidateOnStart()`), options lifetimes, User Secrets, and feature flags, see [Configuration, Options & Feature Flags](configuration.md).

## Dependency selection

Apply the authoritative [Dependency decisions](../SKILL.md#dependency-decisions--license-watchlist) order from the main `.NET Engineering` skill: prefer platform capabilities and existing project dependencies, then consider a small explicit implementation for simple non-sensitive functionality, and finally evaluate a new third-party dependency when its value justifies the added cost.

For architecture-specific decisions, consider whether the dependency creates a meaningful boundary, introduces coupling or lock-in, changes deployment/ownership concerns, or materially reduces complexity.

Do not introduce a new dependency merely to satisfy an architectural preference. Follow the main skill's interactive/headless approval rule before adding one.

Do not implement security-sensitive primitives (cryptography, token parsing, password hashing) yourself merely to avoid a package; custom implementations frequently introduce subtle vulnerabilities.

## Architecture anti-patterns

The following are common architectural warning signs, not automatic defects. Evaluate them against the project's requirements, constraints, existing conventions, and actual abstraction boundaries before recommending changes. Do not refactor an established pattern without a concrete reason tied to the current task.

❌ Microservices without independent deployment, ownership, scaling, or isolation needs.

❌ Generic repositories that only wrap EF Core.

❌ An abstraction for every class “just in case” it needs mocking.

❌ A shared utility/project that becomes a dumping ground for unrelated behavior.

❌ Business rules implemented in Minimal API endpoints, persistence hooks, or AppHost orchestration merely because those layers are convenient.

❌ Architecture where every feature crosses many projects for trivial changes.

## Review questions

Before introducing a layer, project, service, abstraction, or dependency:

- What problem does this solve?
- What coupling does it remove?
- What invariant does it protect?
- What complexity does it introduce?
- Could the existing framework or architecture solve this cleanly?
- Will common changes become easier or harder?
- Is the boundary likely to remain stable?

If the answer is primarily “future flexibility,” prefer waiting until the need is demonstrated.
