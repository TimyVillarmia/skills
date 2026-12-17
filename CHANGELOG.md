# Changelog

## [1.4.11] - 2026-12-17

### Changed
- `dotnet` & `dotnet-11` (`SKILL.md`, `references/architecture.md`): Unified the greenfield architecture default on single-project Vertical Slice Architecture (single-file slices by default, rich `Domain/` entities, Light CQRS) with an evolutionary path to Modular Monolith (logical 1–2 project VSA modules enforced via `NetArchTest` + DB-schema checks), plus Lean Clean Architecture and Minimal/Single-Node alternatives.
- `dotnet` & `dotnet-11` (`SKILL.md`, `references/api.md`, `references/caching.md`, `references/performance.md`, `references/resilience.md`, `references/security.md`): Prioritized first-party `Microsoft.Extensions.*` libraries and added targeted guidance for `Yarp.ReverseProxy`, `System.Threading.RateLimiting` (`CreateChained` and non-HTTP throttling), `Microsoft.Extensions.ServiceDiscovery`, `Microsoft.Kiota.*`, `Microsoft.IO.RecyclableMemoryStream`, `ModelContextProtocol` C# SDK, `System.CommandLine`, and Microsoft Garnet.
- `dotnet-scaffold` (`SKILL.md`): Aligned greenfield intake and Step 5 feature scaffolding to single-file VSA slices by default, added Modular Monolith (VSA inside modules) layout, and paired `NetArchTest.Rules` with DB-schema boundary checks.

## [1.4.10] - 2026-12-09

### Fixed
- `dotnet` (`SKILL.md`, `references/api.md`, `references/testing.md`): Removed `dotnet package search` fallback in favor of `dotnet add package <Pkg>` / `dotnet new mstest` to eliminate Snyk `W011` third-party registry metadata exposure.

## [1.4.9] - 2026-12-09

### Changed
- `dotnet` (`references/efcore.md`): Added PostgreSQL `.HasMethod(...)` index types (`GIN`/`GiST`/`BRIN`, `jsonb_path_ops` scalar-extraction caveat) and LINQ/SQL sargability guardrails.

## [1.4.8] - 2026-12-09

### Fixed
- `dotnet` (`references/database-migrations.md`): Flagged `dotnet ef migrations script --idempotent` incompatibility with PostgreSQL `CREATE INDEX CONCURRENTLY` (`SQLSTATE 25001`), isolated `suppressTransaction: true` migrations, and documented `INVALID` index cleanup (`pg_index.indisvalid = false`).

### Changed
- `dotnet` (`references/database-migrations.md`): Added PostgreSQL `SET LOCAL lock_timeout` + `55P03` retry/`statement_timeout`, PostgreSQL 18 native `NOT NULL NOT VALID` (vs. 12–17 `CHECK NOT VALID`), `AlterColumn` rewrite warning, and EF Core 9+ `PendingModelChangesWarning` / `UseSeeding` guidance.
- `dotnet` (`references/efcore.md`): Added indexing/sizing/constraint guardrails (ESR composite order, `IncludeProperties`, partial outbox indexes, missing FK indexes, SQL Server `HasMaxLength` / `IsUnicode(false)`, `HasCheckConstraint`, `AreNullsDistinct(false)`, PG `EXCLUDE USING gist`), `ExecuteInTransactionAsync` + `verifySucceeded`, EF Core 10 `MultipleParameters` + `EF.Parameter(ids)`, `AsSplitQuery` traps, keyset pagination `CountAsync()` ban, `ExecuteDeleteAsync` batching, `FromSqlRaw($"...")` warning, `SqlQuery<T>` vs. Dapper boundary, `DbContext` pooling caveats, and PG `EXPLAIN (ANALYZE, BUFFERS)` / generic-plan diagnostics.
- `dotnet` (`references/concurrency.md`): Added `xmin` caveats and a new **Database Transactions, Isolation Levels & Upsert Safety** section (no external I/O in open transactions, PG 17+ `transaction_timeout`, deterministic lock ordering, SQL Server RCSI vs. `NOLOCK`, PG `40001` retries, and `ON CONFLICT` vs. `MERGE WITH (HOLDLOCK)`).
- `dotnet` (`references/messaging.md`, `references/multi-tenancy.md`, `references/review.md`): Added `FOR UPDATE SKIP LOCKED` / `READPAST` outbox claim patterns, PostgreSQL RLS defense-in-depth (`SET LOCAL`, non-owner `NOBYPASSRLS` + `FORCE ROW LEVEL SECURITY`), expanded EF Core review checks, and an **EF Core 10 Upgrade & Breaking Changes** table.

## [1.4.7] - 2026-12-08

### Changed
- `dotnet` (`SKILL.md`): Tightened validation reporting to require exact commands/counts and explicit **Unverified Checks**, and added a `.NET` structural enforcement ladder (C# types -> Roslyn analyzers/`.editorconfig` -> architecture/contract tests -> regression tests -> docs last).
- `dotnet` (`references/review.md`): Clarified that `review.md` supplies the `.NET` **Standards** checklist when paired with a horizontal workflow review skill.
- `dotnet-scaffold` (`SKILL.md`): Added optional per-module `README.md` (`src/Modules/<Module>/README.md`) recommendation for Modular Monolith scaffolds.

## [1.4.6] - 2026-12-06

### Added
- `scripts/grade_deterministic.py`: Added deterministic Python grader for the 25 programmatic assertions in `skills/dotnet/evals/evals.json`.
- `scripts/validate_skills.py`: Added `validate_evals()` quality gate validating `evals.json`, `trigger-evals.json`, and `benchmark.json` schema and count sync.
- `skills/dotnet/evals/benchmark.json` & `docs/`: Added blind trigger activation accuracy (`16/16`, `100%`), aggregate and per-eval `Δ Tokens` / `Δ Time` overhead, deterministic vs. LLM-rubric grader tags (`25` / `5`), and `Worth installing` verdict.

## [1.4.5] - 2026-12-05

### Added
- `dotnet` (`skills/dotnet/evals/benchmark.json`): Added 6-eval / 30-assertion benchmark results (`13/30` baseline vs. `30/30` with skill, `+56.7 pp`).
- `docs/` (`index.html`, `app.js`, `data.js`, `styles.css`): Redesigned the `#benchmark` Evals section with an interactive eval overview, clickable per-eval bar matrix synced to all 6 side-by-side code diffs (including `.NET 8 PR Code Review`), and a filterable 30-assertion ledger.

### Changed
- `dotnet` (`evals/evals.json`, `references/api.md`, `references/hosted-services.md`, `references/multi-tenancy.md`, `references/testing.md`): Updated eval expectations and reference guardrails.
- `docs/`: Fixed CSS token mismatches, updated `SKILL.md` line/token counts (`125 lines`, `~3,100 tokens`), and refined hero/nav UX copy.

## [1.4.4] - 2026-11-26

### Fixed
- `dotnet` (`SKILL.md`): Corrected `.NET 9` end-of-support date to May 12, 2026 (while `.NET 8` LTS ended November 10, 2026).
- `dotnet-scaffold` (`SKILL.md`): Aligned Step 5 and Checklist item #4 to support `ActionResult<T>` Controller actions in existing Controller-based brownfield repos instead of forcing Minimal APIs.

### Changed
- `dotnet` (`references/api.md`, `references/security.md`), `dotnet-scaffold/assets/.editorconfig`: Updated Controller/Minimal API guidance and editorconfig rules.

## [1.4.3] - 2026-11-26

### Added
- `dotnet` (`SKILL.md`): Added `Live docs lookup` section routing version-specific `.NET 10+` / `C# 14` / `EF Core` / `ASP.NET Core` / Azure API queries to `microsoft-learn` MCP (`microsoft_docs_search`, `microsoft_code_sample_search`, `microsoft_docs_fetch`) with `npx @microsoft/learn-cli` (`mslearn`) fallback.

### Changed
- `README.md`: Updated `dotnet` reference guide count to `18`, added missing `authorization.md` table entry, and documented optional companion tools (Microsoft Learn MCP / `mslearn` CLI and Aspire).
- `dotnet` (`references/csharp.md`, `references/configuration.md`, `references/hosted-services.md`, `references/api.md`): Pruned generic textbook prose, static URL lists, and redundant boilerplate while preserving all `.NET 10` / `C# 14` guardrails, footguns, and cross-file anchors.

## [1.4.2] - 2026-11-25

### Changed
- `dotnet-scaffold` (v1.3):
  - `scripts/scaffold.cs`: Allowed scaffolding into directories containing VCS/repo metadata (`.git`, `.github`, `.gitignore`, `.gitattributes`, `README.md`, `LICENSE`, `AGENTS.md`, `CLAUDE.md`, `mise.toml`), preserved existing `.gitignore`, and reported blocking project files clearly when present.
  - `assets/Directory.Build.props`: Scoped `.NET` C# properties with `Condition="'$(MSBuildProjectExtension)' == '.csproj'"` so polyglot Aspire/React `.esproj` solutions build cleanly.
  - `assets/.editorconfig`: Suppressed `CA1861` on EF Core CLI-generated `**/Migrations/*.cs` files for Release builds.
  - `SKILL.md`: Added 3-way greenfield routing (backend-first `scaffold.cs` + optional `aspire init`, Aspire-native `aspire new` + **Harden Aspire Solution** checklist, and brownfield existing `.sln`/`.slnx`).

### Fixed
- `dotnet` (`references/authorization.md`, `references/testing.md`): Added `CA1711` suppression on `RolePermission` for `TreatWarningsAsErrors` Release builds and documented running `dotnet test --project` from the repo root containing `global.json` for MTP.

## [1.4.1] - 2026-11-25

### Added
- `dotnet` (`references/authorization.md`): Split authorization out of `security.md` and added the Admin Role Management API contract (`GET /api/permissions`, `/api/roles`, `/api/users/{userId}/roles`), `PermissionDefinition` catalog metadata, 6 invariants (no privilege escalation, system role protection, last-admin lockout prevention, catalog validation, atomic `HybridCache` tag/key invalidation, audit logging), and Role Management regression test cases.

### Changed
- `dotnet` (`SKILL.md`, `references/security.md`, `references/review.md`), `dotnet-scaffold`, `fastendpoints`: Routed authorization and BOLA/IDOR references to `references/authorization.md`.

## [1.4.0] - 2026-11-25

### Added
- `dotnet` (`SKILL.md`, `references/security.md`): Standardized greenfield authorization on tenant-scoped, permission-based RBAC (`<resource>:<action>` grammar, scoped `Role`/`RolePermission`/`RoleAssignment` schema, dynamic `PermissionPolicyProvider` + `PermissionAuthorizationHandler` + `.RequirePermission(...)`, `HybridCache` permission caching, ReBAC/PBAC escalation criteria, and 4-case AuthZ test matrix).

### Changed
- `dotnet-scaffold` (`SKILL.md`): Aligned post-scaffold auth wiring to permission-based RBAC via `RequirePermission(...)`.
- `fastendpoints` (`SKILL.md`, `references/security.md`): Aligned endpoint authorization to lowercase `<resource>:<action>` permissions via `PermissionPolicyProvider` (`Policies($"perm:...")`), discouraged hard-coded `Roles(...)` in greenfield endpoints, and added `IAuthorizationService` resource-ownership guidance.

## [1.3.1] - 2026-11-19

### Changed
- `SKILL.md` & `api.md`: Clarified `TypedResults` (`Results<...>`) for 2–3 direct outcomes vs. `Result`/`ErrorOr` + `.ToIResult()` + `.Produces(...)` for domain-heavy endpoints, and documented the `MapApiEndpoints()` hub pattern to keep `Program.cs` to one line with `MapGroup`.

## [1.3.0] - 2026-11-19

### Added
- `dotnet-scaffold` (v1.1): Greenfield Intake step before `scripts/scaffold.cs` — always asks for auth/IdP (no assumed default), recommends + confirms database (PostgreSQL 18), architecture (Vertical Slice), and extras (Testcontainers, outbox, Aspire); stops and reports when headless.
- `scaffold.cs`: `--database postgres|sqlserver|sqlite|none` selects `Testcontainers.PostgreSql` or `Testcontainers.MsSql` (none for `sqlite`/`none`) and rejects unknown values.

### Changed
- `dotnet` (v1.3): Greenfield defaults now require asking for auth first, and add `AddProblemDetails()` + `IExceptionHandler`, OpenTelemetry + `[LoggerMessage]` + health checks, `JsonSerializerContext`, `AddRequestTimeouts()`, `global.json` SDK pin, and Native EF Core Outbox / `WolverineFx`; `TreatWarningsAsErrors` wording aligned with the Release-only scaffold asset.

### Fixed
- `dotnet-scaffold/assets/Directory.Packages.props`: Pinned `Microsoft.OpenApi` to `2.13.1` (transitive pinning) to resolve `NU1903` (GHSA-v5pm-xwqc-g5wc) in Release builds.

## [1.2.1] - 2026-11-18

### Added
- `api.md`: Documented `.Produces<T>()` / `.Produces(..., contentType)` / `.ProducesProblem()` requirement on untyped `IResult` endpoints so `Microsoft.AspNetCore.OpenApi` emits schemas for generated clients.
- `security.md`: Added `Outbound webhooks` guidance covering `{timestamp}.{payload}` HMAC-SHA256 signing headers and `EndpointUrl` validation beyond `[Url]` (rejecting `#` fragments, enforcing `https`, and blocking private/loopback IPs).

## [1.2.0] - 2026-11-18

### Added
- `scripts/validate_skills.py`, `.github/workflows/validate.yml`, and `mise.toml`: Automated skill validation for frontmatter, line/token budgets, anchor links, and formatting across all skills.
- `SKILL.md`: Greenfield defaults for `.slnx`, `Directory.Build.props` (`TreatWarningsAsErrors`, `AnalysisLevel=latest-recommended`), Central Package Management (`Directory.Packages.props`), PostgreSQL 18, `global.json` (Microsoft.Testing.Platform), NuGet version resolution / `NU19xx` audit hygiene, and "default + 1-line why + ask" guidance.
- `efcore.md` & `database-migrations.md`: Guardrail requiring `dotnet ef` CLI commands for migrations and compiled models instead of hand-editing generated files (`*ModelSnapshot.cs`, `*.Designer.cs`).
- `review.md`: Concrete static security checks (`dotnet package list --vulnerable --include-transitive`, `FromSqlRaw` interpolation, `BinaryFormatter`/weak hashes, wildcard CORS, unmarked endpoints), dev-fixture noise filtering, and one-at-a-time major NuGet upgrade guidance (`dotnet package list --outdated`).

### Changed
- `dotnet` skill (v1.2): Pruned `SKILL.md` to ~101 lines with a `DO NOT USE FOR` Aspire boundary, deduplicated overlapping prose across references, and added `## Contents` TOCs to long references.

## [1.1.2] - 2026-11-17

### Fixed
- `caching.md`: Replaced captured request-scoped `AppDbContext` in `GetUserHandler` with `IDbContextFactory<AppDbContext>` to prevent `ObjectDisposedException` on coalesced `HybridCache` cancellation; switched single-key eviction from `RemoveByTagAsync` to `RemoveAsync`.
- `testing.md`: Applied `MigrateAsync()` before `Respawner.CreateAsync` and inside `CustomApiFactory.InitializeAsync`, changed `public new async ValueTask DisposeAsync()` to `override`, and added `Contract testing for API evolution` to `## Contents`.
- `observability.md` & `security.md`: Added `.AllowAnonymous()` to `/healthz/live` and `/healthz/ready` probes, replaced reflection `JsonSerializer.SerializeAsync` in `WriteJsonResponse` with an AOT-safe string write, replaced culture-sensitive `{TotalAmount:C}` in `[LoggerMessage]` with `{TotalAmount} {Currency}`, updated `KnownNetworks` to `KnownIPNetworks` (.NET 10+ / `ASPDEPR005`), and ordered `UseRateLimiter()` before `UseAuthorization()`.
- `resilience.md`: Called `DisableForUnsafeHttpMethods()` after assigning `ShouldHandle` so custom `Retry-After` checks do not re-enable unsafe HTTP method retries, and removed the redundant `DelayGenerator` block.
- `messaging.md`: Replaced invalid `Version="[8.3.*,9.0.0)"` with `Version="8.3.6"` / `Version="[8.3.0,9.0.0)"`, moved `SaveChangesAsync` outside the per-message `foreach` loop, and added a composite `[Index]` on `OutboxMessage`.
- `database-migrations.md`: Aligned Phase 2 mapped property names (`FullName`, `DisplayName`) with Section 4's `ExecuteUpdateAsync` backfill and removed the $O(N^2)$ `.OrderBy(u => u.Id)` on the batch loop.
- `concurrency.md`: Executed `pg_try_advisory_xact_lock` on `AppDbContext`'s transaction instead of an isolated connection, and changed `[Timestamp]` properties from `init` to `set`.
- `multi-tenancy.md`: Documented `UseAuthentication()` -> `TenantResolutionMiddleware` -> `UseAuthorization()` order, guarded `OriginalValue` in `TenantSaveChangesInterceptor`, and noted EF Core 8/9's 1-argument `HasQueryFilter` overload.
- `api.md`, `configuration.md`, `hosted-services.md`, `SKILL.md`: Injected `IHostEnvironment` in `GlobalExceptionHandler` with 4xx `LogWarning` and `app.UseStatusCodePages()`, clarified `ErrorOr` and `.DisableValidation()` route, noted `<EnableConfigurationBindingGenerator>true</EnableConfigurationBindingGenerator>` and `AddOptionsWithValidateOnStart`, passed `TimeProvider` to `PeriodicTimer`, and added `TypedResults`, `AddValidation()`, and `[OptionsValidator]` to `SKILL.md` greenfield defaults.

## [1.1.1] - 2026-11-17

### Fixed
- `resilience.md`: Fixed `CS0150` compile error in `Retry-After` delay pattern, removed conflicting `HttpClient.Timeout` so `AddStandardResilienceHandler` owns the timeout budget, and noted `ShouldHandle` fail-fast when `Retry-After` exceeds the caller SLA.
- `security.md`: Captured `MapGroup("/api").RequireRateLimiting(...)` and mapped an endpoint onto the group so the rate limit applies.
- `testing.md`: Added `UseMicrosoftTestingPlatformRunner` and `xunit.v3.mtp-v2` to the xUnit v3 project snippet to match the native MTP CLI examples.
- `api.md`: Preserved `BadHttpRequestException.StatusCode` in `GlobalExceptionHandler` (avoiding `413` to `400` rewrites), set `Deprecation` timestamp before `Sunset`, replaced `options.WithProxy(null)` (`CS8625`) with `options.ProxyUrl = null`, and qualified `MapGroup` AOT wording.
- `observability.md`: Removed high-cardinality `customer.id` tag from `OrdersCreatedCounter.Add(1)`.
- `multi-tenancy.md`: Replaced `IConfiguration` injection in `TenantConnectionFactory` with `IOptionsMonitor<TenantDatabaseOptions>` and added `## Contents` TOC.
- `messaging.md`: Added `.NET 9+` label on `Guid.CreateVersion7()`, retry-cap note, and 30-second backoff lease on failed outbox publish.
- `efcore.md`, `caching.md`, `hosted-services.md`, `database-migrations.md`, `csharp.md`, `SKILL.md`: Qualified SQL Server `uniqueidentifier` vs UUIDv7 locality, `HybridCache` scoped `DbContext` lifetime on cancellation, `Channel<T>` volatile scope, provider-neutral `AddColumn<string>`, `ONLINE = ON` support caveat, and `(C# 12+)` section labels.

## [1.1.0] - 2026-11-17

### Added
- `dotnet` skill (v1.1):
  - Explicit `.NET 10 / C# 14` greenfield target version guidance and `< net10.0` EOL awareness (Nov 10, 2026).
  - Three new domain references: `configuration.md` (options validation, lifetimes, User Secrets, `__` env binding, feature flags), `caching.md` (`HybridCache` L1/L2 coherence, stampede protection, Output Caching), and `resilience.md` (HTTP & non-HTTP `ResiliencePipeline`, timeout budgets, `Retry-After`).
  - `api.md`: `MultipartReader` file upload streaming, co-located request size limits, `IFormFile` antiforgery guidance, RFC 9745 `Deprecation` / RFC 8594 `Sunset` headers, and Scalar `.WithProxy(null)` + `AddDocumentTransformer` notes.
  - `security.md`: Identity/passkeys, `JsonWebTokenHandler`, `AddRateLimiter` + `UseForwardedHeaders()` guidance, CORS tightening, and raw-body HMAC webhook verification.
  - `efcore.md`, `csharp.md`, `observability.md`, `testing.md`: `Guid.CreateVersion7()`, `SaveChangesInterceptor` audit fields, dual-provider filtered unique indexes, `CultureInfo.InvariantCulture`, non-root port `8080` / `PublishContainer` defaults, and OpenAPI contract testing.
- Official Aspire skill integration note in `README.md` and `SKILL.md`.

### Changed
- Consolidated options, caching, and HTTP resilience out of `architecture.md`, `api.md`, and `performance.md` into dedicated reference guides with zero duplication.
- Removed stale cross-skill references (`fastendpoints`, `run-tests`) from `dotnet` so it remains standalone.

## [1.0.0] - 2026-11-16

### Added
- `dotnet` skill (v1.0) with 14 domain reference guides for .NET 10 LTS (C#, APIs, architecture, concurrency, database migrations, EF Core, hosted services, messaging, multi-tenancy, observability, performance, code review, security, and testing).
- `fastendpoints` skill (v1.0) covering REPR endpoints, FluentValidation, security, in-process messaging, and integration testing.
- `dotnet-scaffold` skill (v1.0) with `scripts/scaffold.cs` and project templates (`Directory.Build.props`, `Directory.Packages.props`, `global.json`, `TestProject.csproj`, and `SliceTemplate`).
- Repository setup with `README.md`, MIT `LICENSE`, and `.gitignore`.
