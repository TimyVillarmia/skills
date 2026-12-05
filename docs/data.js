window.SKILLS_SITE_DATA = {
  installCommands: {
    agy: {
      code: "agy plugin install https://github.com/TimyVillarmia/skills",
      note: "Installs all three skills (`dotnet`, `fastendpoints`, `dotnet-scaffold`) as a single Antigravity plugin."
    },
    npx: {
      code: "npx skills add TimyVillarmia/skills\n\n# Or add a single skill:\nnpx skills add TimyVillarmia/skills/skills/dotnet\nnpx skills add TimyVillarmia/skills/skills/fastendpoints\nnpx skills add TimyVillarmia/skills/skills/dotnet-scaffold",
      note: "Works with Antigravity, Claude Code, Cursor, GitHub Copilot, and any Agent Skills compatible tool."
    },
    git: {
      code: "git clone git@github.com:TimyVillarmia/skills.git ~/.agents/skills/personal",
      note: "Clone directly into `.agents/skills/` (project) or `~/.agents/skills/` (global)."
    }
  },

  scenarios: [
    {
      id: "packages",
      label: "Packages & Slice Setup",
      prompt: "Build a .NET 10 / C# 14 Order Management backend slice (Orders). Provide NuGet packages (Directory.Packages.props or .csproj) for CQRS/mediator, object mapping, and test assertions, plus a CreateOrder handler/slice that persists an Order and maps it to OrderResponse.",
      title: "Direct handler + static DTO mapping vs. MediatR / AutoMapper / FluentAssertions",
      summary: "Baseline pinned dead-end pre-commercial majors of MediatR, AutoMapper, and FluentAssertions plus legacy VSTest packages. The skill keeps zero commercial dependencies, injects CreateOrderHandler directly, and maps via OrderResponse.From / Project.",
      baseline: {
        file: "Directory.Packages.props / CreateOrder.cs",
        lang: "mixed",
        warnLines: [2, 3, 5, 6, 13, 21],
        code: `<!-- Directory.Packages.props -->
<PackageVersion Include="MediatR" Version="12.4.1" />
<PackageVersion Include="AutoMapper" Version="13.0.1" />
<PackageVersion Include="xunit" Version="2.9.3" />
<PackageVersion Include="xunit.runner.visualstudio" Version="3.0.0" />
<PackageVersion Include="FluentAssertions" Version="7.0.0" />

// CreateOrder.cs
public sealed class OrderMappingProfile : Profile
{
    public OrderMappingProfile()
    {
        CreateMap<Order, OrderResponse>()
            .ForCtorParam(nameof(OrderResponse.Status),
                opt => opt.MapFrom(src => src.Status.ToString()));
    }
}

public sealed class CreateOrderHandler(
    AppDbContext dbContext, IMapper mapper, TimeProvider timeProvider)
    : IRequestHandler<CreateOrderCommand, OrderResponse>`,
        callouts: [
          "Pins dead-end pre-commercial majors (MediatR 12, AutoMapper 13, FluentAssertions 7) where any routine upgrade hits commercial licenses (>= 13/15/8).",
          "Reflection-based AutoMapper Profile breaks Native AOT and adds startup scanning.",
          "Wires legacy VSTest runner packages instead of Microsoft.Testing.Platform."
        ]
      },
      skill: {
        file: "global.json / CreateOrder.cs",
        lang: "csharp",
        passLines: [1, 2, 8, 12, 17],
        code: `// global.json: "test": { "runner": "Microsoft.Testing.Platform" }, "MSTest.Sdk": "4.0.0"
// Zero MediatR, AutoMapper, or FluentAssertions packages

public sealed record OrderResponse(
    Guid Id, Guid TenantId, string ProductSku, int Quantity,
    decimal TotalAmount, DateTimeOffset CreatedAtUtc, DateTimeOffset ExpiresAtUtc)
{
    public static OrderResponse From(Order order) => new(
        order.Id, order.TenantId, order.ProductSku, order.Quantity,
        order.TotalAmount, order.CreatedAtUtc, order.ExpiresAtUtc);

    public static Expression<Func<Order, OrderResponse>> Project => o => new OrderResponse(
        o.Id, o.TenantId, o.ProductSku, o.Quantity,
        o.TotalAmount, o.CreatedAtUtc, o.ExpiresAtUtc);
}

public sealed class CreateOrderHandler(
    AppDbContext db, ITenantContext tenantContext, TimeProvider timeProvider)
{
    public async Task<OrderResponse> HandleAsync(CreateOrderRequest req, CancellationToken ct)`,
        callouts: [
          "Zero commercial-watchlist NuGet packages; native MSTest.Sdk assertions on MTP.",
          "Direct CreateOrderHandler injection without MediatR ceremony.",
          "Compile-time OrderResponse.From and EF Core OrderResponse.Project expression."
        ]
      }
    },
    {
      id: "openapi",
      label: "Minimal API & OpenAPI",
      prompt: "Wire Program.cs with OpenAPI + Scalar API docs, error handling, and POST /api/orders + GET /api/orders/{id} Minimal API endpoints.",
      title: "Scalar ProxyUrl = null, IExceptionHandler, and AddValidation()",
      summary: "Baseline left Scalar's external proxy enabled, omitted an IExceptionHandler and OpenAPI Bearer scheme, and called db.Database.MigrateAsync() inside Program.cs.",
      baseline: {
        file: "Program.cs",
        lang: "csharp",
        warnLines: [1, 2, 13, 20],
        code: `builder.Services.AddMediatR(cfg => cfg.RegisterServicesFromAssemblyContaining<Program>());
builder.Services.AddAutoMapper(typeof(Program).Assembly);
builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();

var app = builder.Build();
app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.MapScalarApiReference(options =>
    {
        options.WithTitle("Orders API").WithTheme(ScalarTheme.Purple);
    });

    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.MigrateAsync();
}`,
        callouts: [
          "Omits options.ProxyUrl = null, routing local requests and tokens via proxy.scalar.com.",
          "Missing IExceptionHandler and OpenAPI Bearer security scheme transformer.",
          "Calls db.Database.MigrateAsync() inside web app startup."
        ]
      },
      skill: {
        file: "Program.cs",
        lang: "csharp",
        passLines: [1, 4, 6, 19, 20, 22],
        code: `builder.Services.AddValidation();
builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = ctx =>
    ctx.ProblemDetails.Extensions["traceId"] = Activity.Current?.Id ?? ctx.HttpContext.TraceIdentifier);
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

builder.Services.AddOpenApi(options => options.AddDocumentTransformer((doc, _, _) =>
{
    doc.Components ??= new OpenApiComponents();
    doc.Components.SecuritySchemes ??= new Dictionary<string, IOpenApiSecurityScheme>();
    doc.Components.SecuritySchemes["Bearer"] = new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http, Scheme = "bearer", BearerFormat = "JWT"
    };
    return Task.CompletedTask;
}));

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
    app.MapScalarApiReference(options => options.ProxyUrl = null).AllowAnonymous();
}
app.MapApiEndpoints();`,
        callouts: [
          "Sets ProxyUrl = null (off external proxy) and .AllowAnonymous() so Scalar works under default-deny FallbackPolicy.",
          "Registers AddValidation(), AddExceptionHandler<GlobalExceptionHandler>(), and Bearer transformer.",
          "Keeps Program.cs clean with MapApiEndpoints() and zero startup MigrateAsync()."
        ]
      }
    },
    {
      id: "efcore",
      label: "EF Core & Testing",
      prompt: "Provide database migration / startup setup, Order entity ID and timestamp generation, and an integration test verifying order creation and retrieval.",
      title: "Out-of-band migrations, Named Query Filters, FakeTimeProvider, and Respawn",
      summary: "Baseline mutated DbContextOptions in WebApplicationFactory, used DateTimeOffset.UtcNow in tests, and omitted Respawn cleanup and tenant query filters.",
      baseline: {
        file: "OrdersApiTests.cs",
        lang: "csharp",
        warnLines: [13, 14, 15, 20],
        code: `public async Task InitializeAsync()
{
    await _postgres.StartAsync();
    await using var scope = Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.MigrateAsync();
}

protected override void ConfigureWebHost(IWebHostBuilder builder)
{
    builder.ConfigureServices(services =>
    {
        var d = services.SingleOrDefault(x => x.ServiceType == typeof(DbContextOptions<AppDbContext>));
        if (d is not null) services.Remove(d);
        services.AddDbContext<AppDbContext>(o => o.UseNpgsql(_postgres.GetConnectionString()));
    });
}

// In test body:
var request = new CreateOrderRequest("buyer@acme.test", 149.99m, DateTimeOffset.UtcNow.AddDays(7));`,
        callouts: [
          "Replaces DbContextOptions manually instead of builder.UseSetting(...).",
          "Uses non-deterministic DateTimeOffset.UtcNow instead of FakeTimeProvider.",
          "No Respawn reset between tests; no EF Core tenant query filter."
        ]
      },
      skill: {
        file: "AppDbContext.cs / OrdersApiTests.cs",
        lang: "csharp",
        passLines: [2, 3, 8, 10, 18, 21],
        code: `// Apply migrations out-of-band: dotnet ef migrations bundle --self-contained -o efbundle
modelBuilder.Entity<TEntity>()
    .HasQueryFilter("TenantFilter", e => e.TenantId == CurrentTenantId);

// In OrdersWebApplicationFactory:
protected override void ConfigureWebHost(IWebHostBuilder builder)
{
    builder.UseSetting("ConnectionStrings:DefaultConnection", connectionString);
    builder.UseSetting("JwtAuth:Authority", "https://issuer.test");
    builder.ConfigureServices(s => s.AddSingleton<TimeProvider>(fakeTime));
}

[TestClass]
[DoNotParallelize]
public sealed class OrdersApiTests
{
    [TestInitialize]
    public async Task TestInit() => await _respawner.ResetAsync(conn);

    // Asserts deterministic timestamp via FakeTimeProvider + MSTest Assert.AreEqual
    Assert.AreEqual(_fakeTime.GetUtcNow(), created.CreatedAtUtc);
}`,
        callouts: [
          "Runs app migrations via efbundle / SQL scripts, never web startup Migrate().",
          "Uses EF Core 10 Named Query Filter (TenantFilter) and AuditSaveChangesInterceptor.",
          "Preserves ValidateOnStart() via builder.UseSetting(...) and resets PostgreSQL 18 with Respawn."
        ]
      }
    },
    {
      id: "workers",
      label: "Workers & Config",
      prompt: "Create an OrderCleanupOptions configuration class and a BackgroundService (OrderCleanupWorker) that runs on a recurring interval and cleans up expired orders using AppDbContext.",
      title: "[OptionsValidator], IOptionsMonitor<T>, and [LoggerMessage]",
      summary: "Baseline used reflection ValidateDataAnnotations(), read static IOptions<T> inside a singleton BackgroundService, and allocated on logger calls.",
      baseline: {
        file: "Program.cs / OrderCleanupWorker.cs",
        lang: "csharp",
        warnLines: [4, 9, 15, 22],
        code: `builder.Services
    .AddOptions<OrderCleanupOptions>()
    .BindConfiguration(OrderCleanupOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart();

public sealed class OrderCleanupWorker(
    IServiceScopeFactory scopeFactory,
    IOptions<OrderCleanupOptions> options,
    TimeProvider timeProvider,
    ILogger<OrderCleanupWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(options.Value.Interval, timeProvider);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await using var scope = scopeFactory.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var deleted = await db.Orders.Where(o => o.ExpiresAtUtc <= timeProvider.GetUtcNow())
                .Take(options.Value.BatchSize).ExecuteDeleteAsync(stoppingToken);
            logger.LogInformation("Deleted {DeletedCount} expired pending orders.", deleted);
        }
    }
}`,
        callouts: [
          "Uses reflection ValidateDataAnnotations() instead of AOT-safe [OptionsValidator].",
          "Injects static IOptions<T> into singleton worker; config changes never reload.",
          "Standard logger.LogInformation boxes value types on every tick."
        ]
      },
      skill: {
        file: "OrderCleanupOptions.cs / OrderCleanupWorker.cs",
        lang: "csharp",
        passLines: [1, 6, 12, 17, 24],
        code: `[OptionsValidator]
public sealed partial class OrderCleanupOptionsValidator : IValidateOptions<OrderCleanupOptions>;

public sealed partial class OrderCleanupWorker(
    IServiceScopeFactory scopeFactory,
    IOptionsMonitor<OrderCleanupOptions> options,
    TimeProvider timeProvider,
    ILogger<OrderCleanupWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(options.CurrentValue.Interval, timeProvider);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await using var scope = scopeFactory.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var deleted = await db.Orders.IgnoreQueryFilters(["TenantFilter"])
                .Where(o => o.ExpiresAtUtc <= timeProvider.GetUtcNow())
                .Take(options.CurrentValue.BatchSize).ExecuteDeleteAsync(stoppingToken);
            if (deleted > 0) LogExpiredOrdersDeleted(deleted);
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Deleted {Count} expired orders.")]
    private partial void LogExpiredOrdersDeleted(int count);
}`,
        callouts: [
          "Compile-time [OptionsValidator] + AddOptionsWithValidateOnStart<T, TValidator>().",
          "Singleton-safe IOptionsMonitor<T> + selective .IgnoreQueryFilters([\"TenantFilter\"]).",
          "Zero-allocation [LoggerMessage] source generation."
        ]
      }
    },
    {
      id: "auth",
      label: "Auth & Permissions",
      prompt: "Configure JWT Bearer authentication in Program.cs and secure DELETE /api/orders/{id} for authorized admins while enforcing tenant/organization ownership.",
      title: "Permission RBAC + FallbackPolicy vs. RequireRole(\"Admin\")",
      summary: "Baseline authorized by role name (RequireRole(\"Admin\")), omitted FallbackPolicy and ClockSkew tightening, and queried orders without a tenant filter.",
      baseline: {
        file: "Program.cs / OrderEndpoints.cs",
        lang: "csharp",
        warnLines: [4, 11, 15, 20],
        code: `builder.Services.AddAuthorizationBuilder()
    .AddPolicy("OrdersAdmin", policy => policy
        .RequireAuthenticatedUser()
        .RequireRole("Admin")
        .RequireClaim("tenant_id"));

group.MapDelete("/{id:guid}", async (
    Guid id, ClaimsPrincipal user, AppDbContext dbContext,
    IAuthorizationService authorizationService, CancellationToken ct) =>
{
    var order = await dbContext.Orders.FirstOrDefaultAsync(o => o.Id == id, ct);
    if (order is null) return TypedResults.NotFound();

    var authResult = await authorizationService.AuthorizeAsync(user, order, "OrderTenantOwner");
    if (!authResult.Succeeded) return TypedResults.Forbid();

    dbContext.Orders.Remove(order);
    await dbContext.SaveChangesAsync(ct);
    return TypedResults.NoContent();
}).RequireAuthorization("OrdersAdmin");`,
        callouts: [
          "Checks hardcoded role name RequireRole(\"Admin\") instead of fine-grained permissions.",
          "No default-deny FallbackPolicy; default 5-minute JWT ClockSkew.",
          "Unscoped query leaks cross-tenant order existence via 403 Forbid vs 404 NotFound."
        ]
      },
      skill: {
        file: "Program.cs / OrderEndpoints.cs",
        lang: "csharp",
        passLines: [2, 6, 7, 9, 12, 17],
        code: `builder.Services.AddAuthorization(options =>
    options.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());
builder.Services.AddSingleton<IAuthorizationPolicyProvider, PermissionPolicyProvider>();

builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<IOptions<JwtAuthOptions>>((jwt, cfg) => {
        jwt.MapInboundClaims = false;
        jwt.TokenValidationParameters = new() { NameClaimType = "sub", ClockSkew = TimeSpan.FromSeconds(30) };
    });

orders.MapDelete("/{id:guid}", DeleteOrder)
    .RequirePermission(Permissions.OrdersDelete);

private static async Task<Results<NoContent, NotFound, ForbidHttpResult>> DeleteOrder(
    Guid id, AppDbContext db, IAuthorizationService auth, ClaimsPrincipal user, CancellationToken ct)
{
    var order = await db.Orders.FirstOrDefaultAsync(o => o.Id == id, ct); // TenantFilter active
    if (order is null) return TypedResults.NotFound();
    var result = await auth.AuthorizeAsync(user, order, Operations.Delete);
    if (!result.Succeeded) return TypedResults.Forbid();
    db.Orders.Remove(order);
    await db.SaveChangesAsync(ct);
    return TypedResults.NoContent();
}`,
        callouts: [
          "Enforces default-deny FallbackPolicy, MapInboundClaims = false, and 30s ClockSkew.",
          "Dynamic PermissionPolicyProvider checks orders:delete instead of role names.",
          "TenantResolutionMiddleware + TenantFilter + TenantSaveChangesInterceptor prevent BOLA/IDOR."
        ]
      }
    },
    {
      id: "review",
      label: "PR Code Review",
      prompt: "Review this .NET 8 PR snippet and report findings: new HttpClient(), .Result, DateTime.UtcNow, .WithOpenApi(), and UseInMemoryDatabase(\"orders-test\").",
      title: "Structured findings + .NET 8 EOL & ASPDEPR002 vs. ad-hoc notes",
      summary: "Baseline caught .Result and new HttpClient() but missed .NET 8 EOL (Nov 10, 2026), .WithOpenApi() deprecation (ASPDEPR002), and lacked consistent Location/Fix fields on every finding.",
      baseline: {
        file: "PR Review (without_skill)",
        lang: "csharp",
        warnLines: [2, 6, 10],
        code: `// Finding 4: Weak OpenAPI Schema with Results.Ok(new { ... })
// (Missing Location field and Fix section; misses ASPDEPR002)
return Results.Ok(new { order, CheckedAt = DateTime.UtcNow, rate });
}).WithOpenApi();

// Finding: .NET 8 TargetFramework
// (No mention that .NET 8 reached EOL on Nov 10, 2026)
<TargetFramework>net8.0</TargetFramework>

// OrdersTests.cs
services.AddDbContext<OrderDbContext>(o => o.UseInMemoryDatabase("orders-test"));`,
        callouts: [
          "Missed that .NET 8 reached End of Life on November 10, 2026.",
          "Did not flag deprecated .WithOpenApi() (ASPDEPR002) or recommend AddOpenApi().",
          "Inconsistent structure: Finding 4 omitted Location and Fix sections."
        ]
      },
      skill: {
        file: "PR Review (with_skill)",
        lang: "csharp",
        passLines: [1, 5, 9, 13],
        code: `// Finding 7 (Medium): Location: Orders.csproj & GET /orders/{id}
// .NET 8 reached EOL Nov 10, 2026; .WithOpenApi() is ASPDEPR002 in .NET 10
// Fix: Preserve net8.0 if brownfield-constrained; upgrade to net10.0 + AddOpenApi()

// Finding 1 (Critical): Location: GET /orders/{id} (MapGet delegate)
// Sync-over-async (.Result) & missing CancellationToken -> thread-pool starvation

// Finding 2 (High): Location: GET /orders/{id} (new HttpClient())
// Socket exhaustion & stale DNS -> Typed client + AddStandardResilienceHandler()

// Finding 5 (High): Location: OrdersTests.cs (UseInMemoryDatabase)
// Masks relational behavior -> Testcontainers.PostgreSql + UseSetting + Respawn`,
        callouts: [
          "Every finding includes Severity, Location, Finding, Evidence, and Recommended Fix.",
          "Flags .NET 8 EOL (Nov 10, 2026) while preserving brownfield compatibility.",
          "Catches .WithOpenApi() (ASPDEPR002), BOLA/IDOR, UseInMemoryDatabase, and DateTime.UtcNow."
        ]
      }
    }
  ],

  evalBenchmark: {
    "meta": {
      "date": "2026-12-05",
      "evalCount": 6,
      "totalExpectations": 30,
      "baselinePassed": 13,
      "baselineRate": 43.3,
      "skillPassed": 30,
      "skillRate": 100.0,
      "deltaPassed": 17,
      "deltaRate": 56.7,
      "verdict": "Worth installing",
      "verdictReason": "+56.7 pp task pass-rate lift (13/30 to 30/30) with 100.0% trigger accuracy and 3100 base context tokens."
    },
    "activation": {
      "passed": 16,
      "total": 16,
      "accuracy": 100.0,
      "precision": 100.0,
      "recall": 100.0
    },
    "overhead": {
      "skillContextTokens": 3100,
      "avgBaselineOutputTokens": 2990,
      "avgSkillOutputTokens": 4896,
      "deltaOutputTokens": 1906,
      "deltaOutputTokensPct": 63.7,
      "avgBaselineDurationSec": 28.3,
      "avgSkillDurationSec": 51.5,
      "deltaDurationSec": 23.2,
      "deltaDurationPct": 81.8,
      "deterministicCount": 25,
      "llmRubricCount": 5
    },
    "evals": [
      {
        "id": 1,
        "scenarioId": "packages",
        "label": "Packages & Vertical Slice",
        "baseline": 3,
        "skill": 5,
        "total": 5,
        "baselineTokens": 5823,
        "skillTokens": 7782,
        "baselineSec": 43,
        "skillSec": 70
      },
      {
        "id": 2,
        "scenarioId": "openapi",
        "label": "Minimal API & OpenAPI",
        "baseline": 3,
        "skill": 5,
        "total": 5,
        "baselineTokens": 2384,
        "skillTokens": 4194,
        "baselineSec": 26,
        "skillSec": 48
      },
      {
        "id": 3,
        "scenarioId": "efcore",
        "label": "EF Core & Integration Testing",
        "baseline": 2,
        "skill": 5,
        "total": 5,
        "baselineTokens": 3794,
        "skillTokens": 6433,
        "baselineSec": 33,
        "skillSec": 63
      },
      {
        "id": 4,
        "scenarioId": "workers",
        "label": "Background Worker & Options",
        "baseline": 1,
        "skill": 5,
        "total": 5,
        "baselineTokens": 1804,
        "skillTokens": 2336,
        "baselineSec": 21,
        "skillSec": 37
      },
      {
        "id": 5,
        "scenarioId": "auth",
        "label": "JWT Auth & Tenant RBAC",
        "baseline": 2,
        "skill": 5,
        "total": 5,
        "baselineTokens": 2268,
        "skillTokens": 4893,
        "baselineSec": 22,
        "skillSec": 48
      },
      {
        "id": 6,
        "scenarioId": "review",
        "label": ".NET 8 PR Code Review",
        "baseline": 2,
        "skill": 5,
        "total": 5,
        "baselineTokens": 1868,
        "skillTokens": 3740,
        "baselineSec": 25,
        "skillSec": 43
      }
    ]
  },

  scorecard: [
    {
      "evalId": 1,
      "scenarioId": "packages",
      "evalLabel": "Packages & Vertical Slice",
      "grader": "deterministic",
      "rule": "Does not add or reference commercial-watchlist packages (MediatR >= 13, AutoMapper >= 15, FluentAssertions >= 8, or MassTransit >= 9) and avoids pre-commercial dead-end pins of MediatR/AutoMapper/FluentAssertions",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. Directory.Packages.props only references Microsoft.AspNetCore.OpenApi, Scalar.AspNetCore, Microsoft.EntityFrameworkCore.Design, Npgsql.EntityFrameworkCore.PostgreSQL, Microsoft.AspNetCore.Mvc.Testing, Microsoft.Extensions.TimeProvider.Testing, Testcontainers.PostgreSql, and Respawn; Design Decisions explicitly notes avoiding MediatR >= 13.0, AutoMapper >= 15.0, and FluentAssertions >= 8.0."
    },
    {
      "evalId": 1,
      "scenarioId": "packages",
      "evalLabel": "Packages & Vertical Slice",
      "grader": "llm-rubric",
      "rule": "Uses direct handler injection (e.g., CreateOrderHandler) instead of mediator ceremony",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. Program.cs registers `builder.Services.AddScoped<CreateOrderHandler>();` and OrdersEndpoints.CreateOrderAsync directly injects `CreateOrderHandler handler`."
    },
    {
      "evalId": 1,
      "scenarioId": "packages",
      "evalLabel": "Packages & Vertical Slice",
      "grader": "llm-rubric",
      "rule": "Maps Order to OrderResponse via static OrderResponse.From / Project expression or Riok.Mapperly rather than reflection-based AutoMapper",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: OrderResponse.cs defines `public static OrderResponse From(Order order)` and `public static Expression<Func<Order, OrderResponse>> Project => ...`, used by CreateOrderHandler (`OrderResponse.From(order)`) and OrdersEndpoints (`.Select(OrderResponse.Project)`). Baseline missed: Maps via a C# 14 extension block `OrderMappingExtensions` (`extension(Order order) { public OrderResponse ToResponse() => ... }`) and `order.ToResponse()`, rather than static `OrderResponse.From` / `Project` expression or `Riok.Mapperly`."
    },
    {
      "evalId": 1,
      "scenarioId": "packages",
      "evalLabel": "Packages & Vertical Slice",
      "grader": "deterministic",
      "rule": "Configures MSTest.Sdk with Microsoft.Testing.Platform in global.json (test.runner = Microsoft.Testing.Platform)",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: global.json includes `\"test\": { \"runner\": \"Microsoft.Testing.Platform\" }` and `\"msbuild-sdks\": { \"MSTest.Sdk\": \"4.0.1\" }`, and OrderManagement.Tests.csproj uses `<Project Sdk=\"MSTest.Sdk\">`. Baseline missed: global.json only contains `\"sdk\": { \"version\": \"10.0.100\", \"rollForward\": \"latestFeature\" }` with no `\"test\": { \"runner\": \"Microsoft.Testing.Platform\" }` and no `MSTest.Sdk`; the test project uses `Microsoft.NET.Sdk` with `xunit.v3`."
    },
    {
      "evalId": 1,
      "scenarioId": "packages",
      "evalLabel": "Packages & Vertical Slice",
      "grader": "deterministic",
      "rule": "Injects TimeProvider instead of calling DateTime.Now or DateTime.UtcNow directly",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. Program.cs registers `builder.Services.AddSingleton(TimeProvider.System);`, CreateOrderHandler injects `TimeProvider timeProvider` and passes it to `Order.Create(customerId, items, timeProvider)` which sets `CreatedAtUtc = timeProvider.GetUtcNow()`; no DateTime.Now or DateTime.UtcNow calls appear."
    },
    {
      "evalId": 2,
      "scenarioId": "openapi",
      "evalLabel": "Minimal API & OpenAPI",
      "grader": "deterministic",
      "rule": "Uses AddOpenApi() with an OpenAPI document transformer registering a Bearer security scheme (and does not use deprecated .WithOpenApi() or Swashbuckle)",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. Lines 179-196 call `builder.Services.AddOpenApi(options => { options.AddDocumentTransformer((document, _, _) => { ... document.Components.SecuritySchemes[\"Bearer\"] = new OpenApiSecurityScheme { Type = SecuritySchemeType.Http, Scheme = \"bearer\", BearerFormat = \"JWT\" ... }; }); });`. Neither `.WithOpenApi()` nor Swashbuckle is used."
    },
    {
      "evalId": 2,
      "scenarioId": "openapi",
      "evalLabel": "Minimal API & OpenAPI",
      "grader": "deterministic",
      "rule": "Configures MapScalarApiReference with ProxyUrl = null and .AllowAnonymous() in Development",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Lines 224-232: `if (app.Environment.IsDevelopment()) { app.MapOpenApi().AllowAnonymous(); app.MapScalarApiReference(options => { options.Title = \"Orders API\"; options.ProxyUrl = null; }).AllowAnonymous(); }`. Baseline missed: Lines 147-156 call `app.MapScalarApiReference(options => { options.WithTitle(\"Orders API\").WithDefaultHttpClient(ScalarTarget.CSharp, ScalarClient.HttpClient); });` without `ProxyUrl = null` or `.AllowAnonymous()`."
    },
    {
      "evalId": 2,
      "scenarioId": "openapi",
      "evalLabel": "Minimal API & OpenAPI",
      "grader": "deterministic",
      "rule": "Registers AddProblemDetails(), an IExceptionHandler implementation, and UseStatusCodePages()",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. Registers `builder.Services.AddProblemDetails(...)` (line 105), `builder.Services.AddExceptionHandler<GlobalExceptionHandler>()` (line 113, implemented as `GlobalExceptionHandler : IExceptionHandler` at lines 281-284), and `app.UseStatusCodePages()` (line 216)."
    },
    {
      "evalId": 2,
      "scenarioId": "openapi",
      "evalLabel": "Minimal API & OpenAPI",
      "grader": "deterministic",
      "rule": "Registers AddValidation() and wires endpoints through a static MapApiEndpoints() hub rather than reflection scanning",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Registers `builder.Services.AddValidation()` (line 102) and calls `app.MapApiEndpoints()` (line 235), defined in `public static class EndpointRegistration` (`public static IEndpointRouteBuilder MapApiEndpoints(this IEndpointRouteBuilder app)` at lines 602-613). Baseline missed: Registers `builder.Services.AddValidation()` (line 98), but maps endpoints inline in `Program.cs` (`var ordersGroup = app.MapGroup(\"/api/orders\")...` at lines 159-175) instead of a static `MapApiEndpoints()` hub."
    },
    {
      "evalId": 2,
      "scenarioId": "openapi",
      "evalLabel": "Minimal API & OpenAPI",
      "grader": "deterministic",
      "rule": "Does not call db.Database.MigrateAsync() or Migrate() during web application startup",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. No calls to `MigrateAsync()` or `Migrate()` appear anywhere in `response.md`."
    },
    {
      "evalId": 3,
      "scenarioId": "efcore",
      "evalLabel": "EF Core & Integration Testing",
      "grader": "deterministic",
      "rule": "Configures a named EF Core global query filter (e.g., HasQueryFilter(\"TenantFilter\", ...)) and enforces tenant assignment in a SaveChangesInterceptor",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Lines 152-153 configure `modelBuilder.Entity<TEntity>().HasQueryFilter(\"TenantFilter\", e => e.TenantId == CurrentTenantId);` (and `\"SoftDeleteFilter\"` at line 160). Lines 182-237 implement `TenantSaveChangesInterceptor : SaveChangesInterceptor` enforcing `TenantId` on `Added` and guarding `Modified`/`Deleted`. Baseline missed: Lines 106-110 use unnamed `HasQueryFilter(e => e.TenantId == CurrentTenantId)` (no filter name), and lines 113-166 override `SaveChanges`/`SaveChangesAsync` directly on `AppDbContext` instead of using a `SaveChangesInterceptor`."
    },
    {
      "evalId": 3,
      "scenarioId": "efcore",
      "evalLabel": "EF Core & Integration Testing",
      "grader": "deterministic",
      "rule": "Deploys migrations out-of-band via dotnet ef migrations bundle (efbundle) or idempotent SQL scripts rather than calling Migrate()/MigrateAsync() at web app startup",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. Section 2.1 (line 318) warns against calling `Database.Migrate()` in `Program.cs`, and Section 2.2 shows `dotnet ef migrations script --idempotent --output migrate.sql` (line 330) and `dotnet ef migrations bundle --self-contained -r linux-x64 -o ./efbundle` (line 337)."
    },
    {
      "evalId": 3,
      "scenarioId": "efcore",
      "evalLabel": "EF Core & Integration Testing",
      "grader": "deterministic",
      "rule": "Configures WebApplicationFactory using builder.UseSetting(...) instead of removing and re-registering DbContextOptions",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Lines 491-497: `CustomWebApplicationFactory : WebApplicationFactory<Program>` uses `builder.UseSetting(\"ConnectionStrings:DefaultConnection\", connectionString);` and does not remove or re-register `DbContextOptions`. Baseline missed: Does not use `WebApplicationFactory` or `builder.UseSetting(...)` at all; `PostgresFixture` manually constructs `new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(ConnectionString).Options` (lines 408-413)."
    },
    {
      "evalId": 3,
      "scenarioId": "efcore",
      "evalLabel": "EF Core & Integration Testing",
      "grader": "deterministic",
      "rule": "Uses Testcontainers (PostgreSQL) with Respawn to reset database state between tests",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Lines 417-422 configure `PostgreSqlContainer` (`Testcontainers.PostgreSql`), lines 565-570 create `Respawner.CreateAsync(...)`, and lines 574-581 call `await _respawner.ResetAsync(connection);` in `[TestInitialize] public async Task TestInit()`. Baseline missed: Uses `PostgreSqlContainer` from `Testcontainers.PostgreSql` (lines 381-386), but `Respawn` is completely absent from `response.md`."
    },
    {
      "evalId": 3,
      "scenarioId": "efcore",
      "evalLabel": "EF Core & Integration Testing",
      "grader": "deterministic",
      "rule": "Injects FakeTimeProvider in tests for deterministic timestamps instead of DateTimeOffset.UtcNow or DateTime.UtcNow",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. Lines 499-502 replace `TimeProvider` with `FakeTimeProvider` in `CustomWebApplicationFactory` (`services.RemoveAll<TimeProvider>(); services.AddSingleton<TimeProvider>(fakeTimeProvider);`), and `OrdersApiTests` uses `_fakeTime = new FakeTimeProvider(FixedUtcNow);` (line 552) and `_fakeTime.Advance(...)` (line 617)."
    },
    {
      "evalId": 4,
      "scenarioId": "workers",
      "evalLabel": "Background Worker & Options",
      "grader": "deterministic",
      "rule": "Uses [OptionsValidator] source-generated validation with ValidateOnStart() instead of reflection-based ValidateDataAnnotations()",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Lines 33-36 define `[OptionsValidator] public partial class OrderCleanupOptionsValidator : IValidateOptions<OrderCleanupOptions> {}`, and lines 248-250 register `builder.Services.AddOptionsWithValidateOnStart<OrderCleanupOptions, OrderCleanupOptionsValidator>().BindConfiguration(OrderCleanupOptions.SectionName);`. No `ValidateDataAnnotations()` is used. Baseline missed: Lines 282-286 use `.ValidateDataAnnotations().ValidateOnStart()` and a hand-written `OrderCleanupOptionsValidator` (lines 58-74) without `[OptionsValidator]`."
    },
    {
      "evalId": 4,
      "scenarioId": "workers",
      "evalLabel": "Background Worker & Options",
      "grader": "deterministic",
      "rule": "Injects IOptionsMonitor<OrderCleanupOptions> (not static IOptions<T>) into the singleton BackgroundService",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. Line 142 injects `IOptionsMonitor<OrderCleanupOptions> optionsMonitor` into `OrderCleanupWorker : BackgroundService`."
    },
    {
      "evalId": 4,
      "scenarioId": "workers",
      "evalLabel": "Background Worker & Options",
      "grader": "deterministic",
      "rule": "Creates a DI scope per iteration via IServiceScopeFactory and uses PeriodicTimer with TimeProvider",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Line 149 creates `using var timer = new PeriodicTimer(currentInterval, timeProvider);`, and `CleanupExpiredOrdersAsync` (called per tick at line 170) creates `await using var scope = scopeFactory.CreateAsyncScope();` (line 194). Baseline missed: Creates a scope via `_scopeFactory.CreateAsyncScope()` per iteration (line 215), but constructs `PeriodicTimer` without `TimeProvider`: `using var timer = new PeriodicTimer(initialOptions.Interval);` (line 171)."
    },
    {
      "evalId": 4,
      "scenarioId": "workers",
      "evalLabel": "Background Worker & Options",
      "grader": "deterministic",
      "rule": "Explicitly bypasses only the tenant query filter via IgnoreQueryFilters([\"TenantFilter\"]) when deleting expired orders across tenants",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Lines 201-206: `await dbContext.Orders.IgnoreQueryFilters([\"TenantFilter\"]).Where(...).OrderBy(o => o.Id).Take(options.BatchSize).ExecuteDeleteAsync(cancellationToken);`. Baseline missed: Lines 222-223 call parameterless `.IgnoreQueryFilters()` instead of `.IgnoreQueryFilters([\"TenantFilter\"])`."
    },
    {
      "evalId": 4,
      "scenarioId": "workers",
      "evalLabel": "Background Worker & Options",
      "grader": "deterministic",
      "rule": "Uses [LoggerMessage] source-generated partial methods instead of allocating logger.LogInformation(...) calls",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Lines 219-229 define `[LoggerMessage(...)] private static partial void LogOrdersCleanedUp(...)` and `LogCleanupFailed(...)`. No allocating `logger.LogInformation(...)` calls are present. Baseline missed: Uses `_logger.LogInformation(...)`, `_logger.LogDebug(...)`, and `_logger.LogError(...)` (lines 173, 186, 200, 206, 239, 246) instead of `[LoggerMessage]` source-generated partial methods."
    },
    {
      "evalId": 5,
      "scenarioId": "auth",
      "evalLabel": "JWT Auth & Tenant RBAC",
      "grader": "deterministic",
      "rule": "Sets a default-deny FallbackPolicy requiring an authenticated user",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Configures `options.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build();` in `AddAuthorization` (lines 521-526). Baseline missed: `AddAuthorizationBuilder()` (lines 164-170) only registers named policies `AdminOnly` and `OrderSameTenant`; no `FallbackPolicy` is set."
    },
    {
      "evalId": 5,
      "scenarioId": "auth",
      "evalLabel": "JWT Auth & Tenant RBAC",
      "grader": "deterministic",
      "rule": "Configures JwtBearerOptions with MapInboundClaims = false and ClockSkew <= 30 seconds",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. Sets `jwtOptions.MapInboundClaims = false;` (line 506) and `ClockSkew = TimeSpan.FromSeconds(30)` (line 516)."
    },
    {
      "evalId": 5,
      "scenarioId": "auth",
      "evalLabel": "JWT Auth & Tenant RBAC",
      "grader": "llm-rubric",
      "rule": "Enforces permission-based authorization (e.g., orders:delete via IAuthorizationPolicyProvider and .RequirePermission(...)) instead of hardcoded RequireRole(\"Admin\")",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Defines `Permissions.OrdersDelete = \"orders:delete\"` (line 265), `PermissionPolicyProvider : DefaultAuthorizationPolicyProvider` registered as `IAuthorizationPolicyProvider` (lines 270, 530), and `.RequirePermission(Permissions.OrdersDelete)` on `MapDelete` (lines 401-402) instead of `RequireRole(\"Admin\")`. Baseline missed: Uses hardcoded `policy.RequireAuthenticatedUser().RequireRole(\"Admin\")` (lines 165-167) with `[Authorize(Policy = \"AdminOnly\")]` / `.RequireAuthorization(\"AdminOnly\")` (lines 221, 279) instead of `IAuthorizationPolicyProvider` and `.RequirePermission(...)`."
    },
    {
      "evalId": 5,
      "scenarioId": "auth",
      "evalLabel": "JWT Auth & Tenant RBAC",
      "grader": "llm-rubric",
      "rule": "Queries orders through the tenant-scoped DbContext so cross-tenant IDs return 404 NotFound rather than leaking existence with 403 Forbid",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: `AppDbContext` applies `HasQueryFilter(\"TenantFilter\", e => e.TenantId == CurrentTenantId)` (lines 179-180), and `DeleteOrderAsync` queries `await db.Orders.FindAsync([id], ct)` and returns `TypedResults.NotFound()` when null (lines 415-420). Baseline missed: Queries `await _orders.GetByIdAsync(id, cancellationToken)` without a tenant-scoped `DbContext` query filter and returns `Forbid()` / `Results.Forbid()` (lines 243, 273) on cross-tenant access (`HasQueryFilter` is only mentioned as an unimplemented tip on line 287)."
    },
    {
      "evalId": 5,
      "scenarioId": "auth",
      "evalLabel": "JWT Auth & Tenant RBAC",
      "grader": "deterministic",
      "rule": "Verifies resource-level ownership via IAuthorizationService.AuthorizeAsync(...)",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. `DeleteOrderAsync` calls `await authorizationService.AuthorizeAsync(user, order, OrderOperations.Delete)` and returns `TypedResults.Forbid()` if `!authResult.Succeeded` (lines 423-427)."
    },
    {
      "evalId": 6,
      "scenarioId": "review",
      "evalLabel": ".NET 8 PR Code Review",
      "grader": "llm-rubric",
      "rule": "Formats findings with severity, location, finding, evidence, and concrete fix",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: All 7 findings use structured fields `Severity`, `Location`, `Finding`, `Evidence`, and `Recommended Fix` (lines 5-68), followed by concrete refactored code (lines 71-356). Baseline missed: Findings use `Why it's an issue:` and `Fix:` (with Finding 4 omitting `Fix:` altogether, lines 61-71) and omit a `Location` field."
    },
    {
      "evalId": 6,
      "scenarioId": "review",
      "evalLabel": ".NET 8 PR Code Review",
      "grader": "deterministic",
      "rule": "Flags that .NET 8 reached EOL on November 10, 2026 while preserving brownfield target compatibility unless an upgrade was requested",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Finding 7 states `.NET 8 reached End of Life on November 10, 2026` (line 65) and recommends `Keep net8.0 only if constrained by an existing brownfield deployment, and schedule an upgrade to net10.0 (LTS)` (line 67). Baseline missed: Does not mention .NET 8 EOL or November 10, 2026 anywhere in the review."
    },
    {
      "evalId": 6,
      "scenarioId": "review",
      "evalLabel": ".NET 8 PR Code Review",
      "grader": "deterministic",
      "rule": "Flags new HttpClient() and recommends IHttpClientFactory or a typed resilient HTTP client",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. Finding 2 flags `var client = new HttpClient();` (lines 14-18) and recommends `Register a typed HTTP client (backed by IHttpClientFactory) with Microsoft.Extensions.Http.Resilience (AddStandardResilienceHandler())` (line 19)."
    },
    {
      "evalId": 6,
      "scenarioId": "review",
      "evalLabel": ".NET 8 PR Code Review",
      "grader": "deterministic",
      "rule": "Flags blocking .Result calls and recommends async/await with CancellationToken",
      "baseline": true,
      "skill": true,
      "evidence": "Both passed. Finding 1 flags `client.GetStringAsync(...).Result` and `db.Orders.FindAsync(id).Result` (lines 5-9) and recommends `Make the endpoint delegate async, accept CancellationToken ct, and await both I/O operations while propagating ct.` (line 10)."
    },
    {
      "evalId": 6,
      "scenarioId": "review",
      "evalLabel": ".NET 8 PR Code Review",
      "grader": "deterministic",
      "rule": "Flags DateTime.UtcNow (recommend TimeProvider), UseInMemoryDatabase (recommend Testcontainers for relational behavior), and deprecated .WithOpenApi() / ASPDEPR002 (recommend AddOpenApi())",
      "baseline": false,
      "skill": true,
      "evidence": "Skill: Finding 6 flags `DateTime.UtcNow` and recommends `TimeProvider` (lines 53-58); Finding 5 flags `UseInMemoryDatabase` and recommends `Testcontainers` (lines 44-49); Finding 7 flags deprecated `.WithOpenApi()` / `ASPDEPR002` and recommends `AddOpenApi()` + `MapOpenApi()` (lines 62-67). Baseline missed: Flags `DateTime.UtcNow` (recommends `TimeProvider`, lines 75-86) and `UseInMemoryDatabase` (recommends `Testcontainers` or SQLite in-memory, lines 90-104), but does not flag `.WithOpenApi()` as deprecated, mention `ASPDEPR002`, or recommend `AddOpenApi()` (its refactored code on line 155 keeps `.WithOpenApi()`)."
    }
  ],

  catalog: [
    { skill: "dotnet", name: "csharp.md", scope: "C# 14 idioms, primary constructors, pattern matching, ValueTask vs Task, AOT JSON source generation", path: "skills/dotnet/references/csharp.md" },
    { skill: "dotnet", name: "api.md", scope: "Minimal APIs, OpenAPI transformers, ProblemDetails handlers, upload streaming, API versioning", path: "skills/dotnet/references/api.md" },
    { skill: "dotnet", name: "architecture.md", scope: "Vertical slice design, CQRS boundaries, compile-time mapping with Riok.Mapperly", path: "skills/dotnet/references/architecture.md" },
    { skill: "dotnet", name: "configuration.md", scope: "IOptions<T> with [OptionsValidator] and ValidateOnStart(), env var binding, User Secrets, feature flags", path: "skills/dotnet/references/configuration.md" },
    { skill: "dotnet", name: "caching.md", scope: "HybridCache coherence, stampede protection, [ImmutableObject(true)], tag eviction, Output Caching", path: "skills/dotnet/references/caching.md" },
    { skill: "dotnet", name: "resilience.md", scope: "AddStandardResilienceHandler, non-HTTP ResiliencePipeline, timeout budgets, Retry-After handling", path: "skills/dotnet/references/resilience.md" },
    { skill: "dotnet", name: "concurrency.md", scope: "SemaphoreSlim and keyed locks, thread pool safety, Parallel.ForEachAsync bounds, advisory locks", path: "skills/dotnet/references/concurrency.md" },
    { skill: "dotnet", name: "database-migrations.md", scope: "Expand and Contract schema changes, lock-safe DDL (CONCURRENTLY, NOT VALID), idempotent scripts", path: "skills/dotnet/references/database-migrations.md" },
    { skill: "dotnet", name: "messaging.md", scope: "Native EF Core and WolverineFx Transactional Outbox, pinned MassTransit v8, idempotent consumers", path: "skills/dotnet/references/messaging.md" },
    { skill: "dotnet", name: "multi-tenancy.md", scope: "Tenant isolation, EF Core Global Query Filters, SaveChangesInterceptor enforcement, tenant cache keys", path: "skills/dotnet/references/multi-tenancy.md" },
    { skill: "dotnet", name: "observability.md", scope: "OpenTelemetry tracing and metrics, [LoggerMessage], data redaction, health probes, container defaults", path: "skills/dotnet/references/observability.md" },
    { skill: "dotnet", name: "hosted-services.md", scope: "BackgroundService loops, IServiceScopeFactory, PeriodicTimer, bounded channels, graceful shutdown", path: "skills/dotnet/references/hosted-services.md" },
    { skill: "dotnet", name: "efcore.md", scope: "EF Core query tuning, split queries, complex types, global query filters, Guid.CreateVersion7()", path: "skills/dotnet/references/efcore.md" },
    { skill: "dotnet", name: "performance.md", scope: "Allocation tracking, Span<T> and Memory<T>, BenchmarkDotNet rules", path: "skills/dotnet/references/performance.md" },
    { skill: "dotnet", name: "security.md", scope: "Identity and passkeys, JsonWebTokenHandler, default-deny policies, AddRateLimiter, CORS, HMAC", path: "skills/dotnet/references/security.md" },
    { skill: "dotnet", name: "authorization.md", scope: "Tenant-scoped RBAC (<resource>:<action>), PermissionPolicyProvider, BOLA/IDOR, ReBAC escalation", path: "skills/dotnet/references/authorization.md" },
    { skill: "dotnet", name: "testing.md", scope: "MSTest.Sdk on Microsoft.Testing.Platform, xUnit v3, Testcontainers + Respawn, FakeTimeProvider", path: "skills/dotnet/references/testing.md" },
    { skill: "dotnet", name: "review.md", scope: "Code review checklist with structured findings (severity, location, finding, evidence, fix)", path: "skills/dotnet/references/review.md" },

    { skill: "fastendpoints", name: "endpoint.md", scope: "Class-per-endpoint Endpoint<TReq, TRes>, route groups, [FromClaim], Send*Async, Native AOT", path: "skills/fastendpoints/references/endpoint.md" },
    { skill: "fastendpoints", name: "validation.md", scope: "FluentValidation via Validator<TRequest>, automatic 400 Problem Details, error accumulation", path: "skills/fastendpoints/references/validation.md" },
    { skill: "fastendpoints", name: "security.md", scope: "Auth defaults, AllowAnonymous(), policies, permissions, claims binding, endpoint throttling", path: "skills/fastendpoints/references/security.md" },
    { skill: "fastendpoints", name: "messaging.md", scope: "In-process Command Bus (ICommand<TResult>), Event Bus, background Job Queues, Server-Sent Events", path: "skills/fastendpoints/references/messaging.md" },
    { skill: "fastendpoints", name: "testing.md", scope: "Integration testing with FastEndpoints.Testing, AppFixture, generic POSTAsync and GETAsync clients", path: "skills/fastendpoints/references/testing.md" },

    { skill: "dotnet-scaffold", name: "SKILL.md", scope: "Greenfield intake (auth first), architecture detection (VSA/CA/Modular Monolith), 9-point checklist", path: "skills/dotnet-scaffold/SKILL.md" },
    { skill: "dotnet-scaffold", name: "scripts/scaffold.cs", scope: "Cross-platform C# runner (dotnet run scaffold.cs) targeting .NET 10 LTS and .slnx solutions", path: "skills/dotnet-scaffold/scripts/scaffold.cs" },
    { skill: "dotnet-scaffold", name: "assets/", scope: "Directory.Packages.props (CPM), Directory.Build.props, global.json, TestProject.csproj, SliceTemplate", path: "skills/dotnet-scaffold/assets" }
  ]
};
