# Testing Engineering

Use this reference when designing, writing, repairing, or scaffolding tests in modern .NET.

## Contents

- [Official references](#official-references)
- [Core testing principles](#core-testing-principles)
- [Framework standards](#framework-standards)
- [Running focused tests](#running-focused-tests)
- [Persistence testing with Testcontainers](#persistence-testing-with-testcontainers)
- [Alternative: xUnit v3 Implementation Pattern](#alternative-xunit-v3-implementation-pattern)
- [Deterministic time testing](#deterministic-time-testing)
- [Contract testing for API evolution](#contract-testing-for-api-evolution)
- [Backfilling tests for existing code](#backfilling-tests-for-existing-code)
- [Anti-patterns to reject](#anti-patterns-to-reject)

## Official references

- Microsoft Testing Platform (MTP): https://learn.microsoft.com/dotnet/core/testing/unit-testing-platform-overview
- MSTest.Sdk: https://learn.microsoft.com/dotnet/core/testing/unit-testing-mstest-sdk
- xUnit v3: https://xunit.net/docs/getting-started/v3/cmdline
- Testcontainers for .NET: https://dotnet.testcontainers.org/
- WebApplicationFactory: https://learn.microsoft.com/aspnet/core/test/integration-tests
- Respawn: https://github.com/jbogard/Respawn
- FakeTimeProvider: https://learn.microsoft.com/dotnet/api/microsoft.extensions.time.testing.faketimeprovider

---

## Core testing principles

1. **Test behavior, not implementation.** Call code the way its users or HTTP consumers do. Assert externally observable outputs, state changes, and responses. Never write tests that break when internal private methods or implementation details are refactored.
2. **Match test type to risk boundary:**
   - **Unit tests:** For pure domain logic, complex algorithms, validators, and deterministic state transitions. Fast, zero I/O, no network or database.
   - **Integration tests (`WebApplicationFactory`):** For HTTP routing, middleware, model binding, authorization, status codes, and serialization.
   - **Persistence tests (`Testcontainers`):** For real database queries, migrations, transactions, and concurrency behavior.
3. **No in-memory databases for relational testing.** The EF Core In-Memory provider (`UseInMemoryDatabase`) does not enforce foreign keys, unique constraints, transactions, column types, or database-specific SQL functions. It gives false confidence. Use Testcontainers for relational database tests; if Docker is unavailable in the environment, report the persistence suite under **Unverified Checks** rather than substituting `UseInMemoryDatabase`.
4. **Deterministic time.** For business logic with time-dependent branching (deadlines, expirations, schedules), inject `TimeProvider` and control time in tests using `FakeTimeProvider` rather than calling `DateTime.UtcNow` directly.
5. **Contract change vs. regression.** When a test fails after a code change, verify whether it reflects an intentional contract/spec change or an unintended regression in production code before touching assertions—never bulk-rewrite failing tests just to turn the suite green.

---

## Framework standards

### Primary default: current MSTest.Sdk (resolve version)

For greenfield projects, prefer **current MSTest.Sdk**. It runs natively on the **Microsoft Testing Platform (MTP)**, compiles as a test executable, and eliminates traditional runner boilerplate.

Scaffold or resolve `MSTest.Sdk` via `dotnet new mstest` / `dotnet add package MSTest.Sdk` (or official Microsoft Learn docs) and configure both `test.runner` and `msbuild-sdks` in `global.json` (on .NET 10+ SDKs, `MSTest.Sdk` 4.x / MTP 2.x requires `"test": { "runner": "Microsoft.Testing.Platform" }` in `global.json`; the legacy VSTest target is unsupported):
```json
{
  "test": {
    "runner": "Microsoft.Testing.Platform"
  },
  "msbuild-sdks": {
    "MSTest.Sdk": "<latest-stable-version>"
  }
}
```
Or specify the resolved version directly on the project root element: `<Project Sdk="MSTest.Sdk/<latest-stable-version>">`.

#### Project File (`.csproj`)
```xml
<Project Sdk="MSTest.Sdk">
  <PropertyGroup>
    <!-- Use repository target framework; default to net11.0 (STS) for greenfield -->
    <TargetFramework>net11.0</TargetFramework>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>enable</Nullable>
  </PropertyGroup>

  <ItemGroup>
    <!-- Resolve compatible package versions dynamically in Directory.Packages.props under CPM -->
    <PackageReference Include="Microsoft.AspNetCore.Mvc.Testing" />
    <PackageReference Include="Testcontainers.PostgreSql" />
    <PackageReference Include="Respawn" />
  </ItemGroup>
</Project>
```

---

### Alternative standard: xUnit v3

For repositories with established xUnit conventions, or teams that prefer constructor-injected fixtures (`IClassFixture<T>`, `ICollectionFixture<T>`), use **xUnit v3**.

#### Project File (`.csproj`)
```xml
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <!-- Use repository target framework; default to net11.0 (STS) for greenfield -->
    <TargetFramework>net11.0</TargetFramework>
    <OutputType>Exe</OutputType>
    <UseMicrosoftTestingPlatformRunner>true</UseMicrosoftTestingPlatformRunner>
    <ImplicitUsings>enable</ImplicitUsings>
    <Nullable>enable</Nullable>
  </PropertyGroup>

  <ItemGroup>
    <!-- Resolve compatible package versions dynamically in Directory.Packages.props under CPM -->
    <PackageReference Include="xunit.v3.mtp-v2" />
    <PackageReference Include="Microsoft.AspNetCore.Mvc.Testing" />
    <PackageReference Include="Testcontainers.PostgreSql" />
    <PackageReference Include="Respawn" />
  </ItemGroup>
</Project>
```

---

## Running focused tests

Inspect `global.json`, project files and imported properties before choosing command syntax. SDK 10+ (including .NET 11 SDK) uses native MTP mode when `global.json` selects `"test": { "runner": "Microsoft.Testing.Platform" }` (required for `MSTest.Sdk` 4.x / MTP 2.x; the legacy VSTest target is rejected). On .NET 11 SDK, `dotnet test` adds `DOTNET_TEST_RUNNER`, `--timeout`, `--maximum-failed-tests`, `--no-dependencies`, `--results-directory-layout per-module`, and xUnit v3 templates defaulting to MTP; in containers, ensure VSTest has a writable artifacts base directory if using VSTest (`Microsoft.NET.Test.SDK` 11+ no longer pulls `Newtonsoft.Json`).

| Detected runner/framework | Focused command example |
|---|---|
| VSTest (legacy `Microsoft.NET.Test.Sdk`) | `dotnet test Tests.csproj --filter "FullyQualifiedName~Tests.Method"` |
| SDK 10+ native MTP / MSTest | `dotnet test --project Tests.csproj --filter "FullyQualifiedName~Tests.Method"` |
| SDK 10+ native MTP / xUnit v3 | `dotnet test --project Tests.csproj --filter-method "Tests.Method"` |

- **Working directory matters for MTP:** Run `dotnet test --project ...` from inside the repository root containing `global.json` (`"runner": "Microsoft.Testing.Platform"`); invoking it from an external directory falls back to VSTest and fails with `MSB1001`.

For an executable MTP bridge in VSTest command mode (older SDKs / MTP 1.x), pass the framework's MTP arguments after `--`; keep dotnet/MSBuild options before it. Native MTP takes those arguments directly. Tree-node filters belong to frameworks that support them, not to MTP generally. Confirm the selected run executed the intended nonzero set of tests using the installed runner's help.

## Persistence testing with Testcontainers

When testing Entity Framework Core, Dapper, or raw SQL queries, use **Testcontainers**. It spins up an ephemeral, real Docker container for your database.

### 1. The Database Fixture (MSTest)

Manage container lifecycle using `[AssemblyInitialize]` and `[AssemblyCleanup]` (or `[ClassInitialize]`):

```csharp
using Testcontainers.PostgreSql;

[TestClass]
public static class DatabaseFixture
{
    private static readonly PostgreSqlContainer Container = new PostgreSqlBuilder("postgres:16-alpine")
        .WithDatabase("test_db")
        .WithUsername("postgres")
        .WithPassword("postgres")
        .WithCleanUp(true)
        .Build();

    public static string ConnectionString => Container.GetConnectionString();

    [AssemblyInitialize]
    public static async Task AssemblyInitialize(TestContext context)
    {
        await Container.StartAsync();
    }

    [AssemblyCleanup]
    public static async Task AssemblyCleanup()
    {
        await Container.DisposeAsync();
    }
}
```

---

### 2. Custom `WebApplicationFactory` Integration

Override the application's database configuration with the container's dynamic connection string using `builder.UseSetting`:

```csharp
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

public class CustomWebApplicationFactory<TProgram>(string connectionString) : WebApplicationFactory<TProgram>
    where TProgram : class
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        // Override connection string via configuration rather than mutating DI service descriptors.
        // This preserves DbContext pooling, interceptors, and provider registrations.
        builder.UseSetting("ConnectionStrings:DefaultConnection", connectionString);
    }
}
```

---

### 3. Satisfying `ValidateOnStart()` in Integration Tests

When required options enforce `ValidateOnStart()`, `WebApplicationFactory` will throw `OptionsValidationException` during host build if required keys are missing from test configuration.

**Industry standard practices:**
- **Static test defaults:** Define baseline values in `appsettings.Testing.json` (e.g. dummy external URLs, disabled telemetry, test API keys).
- **Dynamic test values:** Inject dynamic values (e.g. Testcontainers ephemeral ports, dynamic connection strings) into the configuration pipeline via `builder.UseSetting(key, value)` or `builder.ConfigureAppConfiguration(cb => cb.AddInMemoryCollection(...))`.
- **Do not bypass via DI mutation:** Do not replace `IOptions<T>` in DI with mocks or unvalidated instances. Overriding through `IConfiguration` preserves the full validation lifecycle and tests the application's real configuration binding. (If a test genuinely must swap a `DbContext` provider in DI, EF Core 11 provides `services.RemoveDbContext<T>()` to remove the context registration and its configuration cleanly.)

---

### 4. Fast Table Truncation with Respawn

Restarting containers between tests is too slow (5–10s). Re-creating database schemas between tests is also slow. Instead, use **Respawn** to truncate tables in ~5ms between test runs.

> [!IMPORTANT]
> When multiple test methods or classes share a single database container reset by Respawn, you must prevent parallel execution on that test suite (e.g. using `[DoNotParallelize]` in MSTest) to avoid race conditions.

```csharp
using System.Net;
using System.Net.Http.Json;
using Respawn;

[TestClass]
[DoNotParallelize] // Essential: prevents test concurrency races when sharing a single database reset by Respawn
public class OrdersApiTests
{
    private static CustomWebApplicationFactory<Program> _factory = null!;
    private static HttpClient _client = null!;
    private static Respawner _respawner = null!;
    private static string _connectionString = null!;

    [ClassInitialize]
    public static async Task ClassInit(TestContext context)
    {
        _connectionString = DatabaseFixture.ConnectionString;
        _factory = new CustomWebApplicationFactory<Program>(_connectionString);
        _client = _factory.CreateClient();

        // Apply EF Core migrations before initializing Respawn
        await using (var scope = _factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.Database.MigrateAsync();
        }

        // Initialize Respawn checkpoint using an opened DbConnection
        await using var connection = new Npgsql.NpgsqlConnection(_connectionString);
        await connection.OpenAsync();
        _respawner = await Respawner.CreateAsync(connection, new RespawnerOptions
        {
            SchemasToInclude = ["public"],
            TablesToIgnore = ["__EFMigrationsHistory"],
            DbAdapter = DbAdapter.Postgres
        });
    }

    [TestInitialize]
    public async Task TestInit()
    {
        // Reset database state before each test using an opened connection
        await using var connection = new Npgsql.NpgsqlConnection(_connectionString);
        await connection.OpenAsync();
        await _respawner.ResetAsync(connection);
    }

    [ClassCleanup]
    public static async Task ClassCleanup()
    {
        _client.Dispose();
        await _factory.DisposeAsync();
    }

    [TestMethod]
    public async Task CreateOrder_ValidPayload_ReturnsCreatedAndPersists()
    {
        // Arrange
        var command = new CreateOrderRequest("Product-101", 3);

        // Act
        var response = await _client.PostAsJsonAsync("/orders", command);

        // Assert (using framework-native assertions)
        Assert.AreEqual(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<OrderResponse>();
        Assert.IsNotNull(created);
        Assert.AreEqual(3, created.Quantity);
    }
}
```

---

## Alternative: xUnit v3 Implementation Pattern

For xUnit v3, use `IAsyncLifetime` on a `WebApplicationFactory<Program>` fixture:

```csharp
public class CustomApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer _container = new PostgreSqlBuilder("postgres:16-alpine")
        .Build();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:DefaultConnection", _container.GetConnectionString());
    }

    public async ValueTask InitializeAsync()
    {
        await _container.StartAsync();
        await using var scope = Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await _container.DisposeAsync();
    }
}

public class OrdersApiTests(CustomApiFactory factory) : IClassFixture<CustomApiFactory>
{
    [Fact]
    public async Task CreateOrder_ValidRequest_ReturnsCreated()
    {
        var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/orders", new CreateOrderRequest("ItemA", 5));
        
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }
}
```

---

## Deterministic time testing

Avoid calling `DateTime.UtcNow` directly in business logic because it introduces non-deterministic test behavior. Inject `TimeProvider` instead so that time-dependent logic (deadlines, expirations, schedules), `SaveChangesInterceptor` audit fields (`CreatedAtUtc`/`UpdatedAtUtc`), and ASP.NET Core 11 Identity (lockouts, token expiration) can be deterministically controlled in tests by registering `FakeTimeProvider` in DI:

```csharp
// In production service:
public class TrialService(TimeProvider timeProvider)
{
    public bool IsExpired(DateTimeOffset startedAt) =>
        timeProvider.GetUtcNow() - startedAt > TimeSpan.FromDays(14);
}

// In test method:
[TestMethod]
public void Trial_After15Days_IsExpired()
{
    var fakeTime = new Microsoft.Extensions.Time.Testing.FakeTimeProvider();
    var service = new TrialService(fakeTime);
    var start = fakeTime.GetUtcNow();

    fakeTime.Advance(TimeSpan.FromDays(15));

    Assert.IsTrue(service.IsExpired(start));
}

// In WebApplicationFactory integration tests:
builder.ConfigureTestServices(services =>
{
    services.RemoveAll<TimeProvider>();
    services.AddSingleton<TimeProvider>(fakeTime);
});
```

---

## Contract testing for API evolution

When backward compatibility with external consumers matters, verify HTTP contracts in CI by diffing the generated `/openapi/v1.json` document against a checked-in baseline or snapshot-testing the OpenAPI JSON output inside `WebApplicationFactory` integration tests.

---

## Backfilling tests for existing code

When adding or improving test coverage for an existing feature or use case:

1. **Locate the slice & enumerate outcomes:** Read the command/query, handler, validator, and endpoint first. List every distinct outcome — each guard/failure branch and the happy path — before writing tests.
2. **Extend existing suites:** Check existing unit and integration test classes for the feature first; extend them rather than creating duplicate files or fixtures.
3. **Meet the minimum coverage bar per slice:**
   - **Handler / domain unit tests:** One test per failure/guard branch (asserting the exact domain error/result) plus a happy-path test asserting persisted state and raised domain events where applicable.
   - **Validator tests:** One failing test per validation rule plus one fully valid input.
   - **HTTP integration tests (`WebApplicationFactory` + `Testcontainers`):** One unauthorized test (`401`) for new protected route families, one happy-path test verifying persisted state via a follow-up `GET` (or database read), and one error-translation test (`400`/`404`/`409`) when the handler has failure paths.

---

## Anti-patterns to reject

- **Mocking DbContext / DbSet:** Mocks cannot simulate relational expressions, joins, tracking state, or SQL translation errors.
- **In-Memory EF Core Provider:** Does not enforce foreign keys or constraints. Use Testcontainers.
- **Testing Private Methods:** If private logic is complex enough to need independent testing, extract it into a focused, pure domain collaborator.
- **Testing Frameworks in Unit Tests:** Do not test whether EF Core or ASP.NET Core works; test your business rules and mapping logic.
