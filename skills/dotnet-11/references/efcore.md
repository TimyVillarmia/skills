# EF Core

Use this reference when working with Entity Framework Core, relational persistence, queries, transactions, migrations, or database-related performance.

**Official references:**

- [EF Core documentation](https://learn.microsoft.com/en-us/ef/core/)
- [EF Core what's new](https://learn.microsoft.com/en-us/ef/core/what-is-new/)

## DbContext

Treat `DbContext` as a short-lived unit of work and use dependency injection with the lifetime appropriate to the application model. Never share a context instance concurrently across unrelated operations because `DbContext` is not thread-safe; concurrent access causes unhandled state exceptions or silent data corruption.

- For high-throughput Web APIs, consider `AddDbContextPool<TContext>` to reduce per-request context instantiation allocations—except when `DbContext` injects scoped services (such as `ITenantContext`) via its constructor, which is incompatible with pooling. Note that `OnConfiguring` runs **only once** per pooled instance, and custom fields on the derived `DbContext` or manually altered `DbConnection` state (`SET SESSION`, temp tables) are **not** reset across pool leases.
- For background services, message consumers, or parallel tasks, inject `IDbContextFactory<TContext>` and create isolated, short-lived instances via `CreateDbContextAsync()`.

## Modeling

Model actual domain and database constraints explicitly:

- required vs optional properties
- keys and alternate keys
- indexes
- foreign keys and relationships
- delete behavior
- unique constraints
- value conversions
- choose the appropriate value-object representation: complex types, owned entities, or JSON columns (see trade-offs below).

Prefer database-enforced constraints for invariants that must hold regardless of application path.

- **Keys:** Prefer `Guid.CreateVersion7()` (.NET 9+, or PostgreSQL 18 native `uuidv7()`) over `Guid.NewGuid()` (UUIDv4) for client-generated GUID primary keys on standard byte-ordered UUID stores (e.g., PostgreSQL `uuid`) to preserve sequential B-tree index locality and avoid page-split fragmentation; on SQL Server `uniqueidentifier` (which sorts bytes 10–15 first), rely on EF Core's SQL Server sequential GUID value generator (via `ValueGeneratedOnAdd()`) or a database default such as `NEWSEQUENTIALID()` instead. Note that UUIDv7 is 16 bytes vs. 8-byte `bigint` in every FK and secondary index and leaks exact creation timestamp/insert velocity if exposed in public URLs—use internal `bigint` + an opaque public ID when index width or timestamp privacy matters.

### Indexing, Column Sizing & Constraints

- **Composite index column order (ESR rule):** Order columns **Equality (`=`, `IN`) -> Sort (`ORDER BY`) -> Range (`>`, `<`, `BETWEEN`)** (choose `(eq, sort, range)` to avoid sorts vs. `(eq, range, sort)` to narrow range scans).
- **Covering `INCLUDE` indexes:** Use `.HasIndex(e => e.Key).IncludeProperties(e => new { e.Col1, e.Col2 })` for Index-Only Scans without bloating B-tree branch pages (PostgreSQL requires healthy `autovacuum` visibility maps).
- **Partial/filtered indexes:** Index small hot subsets beyond soft-delete, such as unprocessed outbox rows (`HasFilter("\"ProcessedOnUtc\" IS NULL")`).
- **Foreign key indexes:** Neither PostgreSQL nor SQL Server auto-indexes FKs; unindexed child FKs in raw SQL or DB-first schemas cause per-row sequential scans on parent deletes and deadlock amplification.
- **SQL Server string sizing:** Always configure `.HasMaxLength(n)` (and `.IsUnicode(false)` for `varchar`) on SQL Server. Unconfigured `string` -> `nvarchar(max)` cannot be a B-tree key, bloats sort/hash memory grants (`RESOURCE_SEMAPHORE` waits), and causes `CONVERT_IMPLICIT` scans against `varchar` columns. (PostgreSQL `text` has no such penalty.)
- **Database constraints:** Enforce domain invariants with `ToTable(t => t.HasCheckConstraint(...))` (double-quote PascalCase identifiers on PostgreSQL), PostgreSQL `UNIQUE NULLS NOT DISTINCT` via `.AreNullsDistinct(false)`, and PostgreSQL `EXCLUDE USING gist` via raw migration SQL (`btree_gist`) for non-overlapping ranges.
- **Non-B-tree PostgreSQL index methods:** Use `.HasMethod(...)` when B-tree does not fit—`gin` (`jsonb` with `jsonb_path_ops`, `tsvector` full-text search, arrays), `gist` (`ltree`, ranges/geo), and `brin` (large append-only time-series/log tables). Note GIN does not accelerate `data->>'key' = '...'` scalar filters (use a functional B-tree index or promote to a column).
- **Sargability:** Never wrap an indexed column in a function or leading wildcard in LINQ/SQL (`x.Email.ToLower() == ...`, `x.CreatedAt.Year == 2026`, `Contains` -> `LIKE '%x%'`)—it disables B-tree seeks. Use half-open ranges (`>= start && < end`), case-insensitive collation/`citext`, or an expression/trigram index.

### Value Objects: Complex Types vs Owned Entities vs JSON Columns

Evaluate capabilities against the project's EF Core target version:

| Pattern | Best For | Version Support & Capabilities | Trade-offs & Limitations |
|---|---|---|---|
| **Complex Types (`[ComplexType]`)** | Value objects without independent identity (e.g. `Address`, `Money`) mapped to owner table columns | **EF Core 8+**: Flat, required value types.<br>**EF Core 9**: `GroupBy` and primitive collections.<br>**EF Core 10**: Optional (nullable) complex properties and complex collections.<br>**EF Core 11**: Supported on TPT/TPC inheritance, lambda chaining (`Property(e => e.Details.Description)`), and keys/indexes on complex properties. | Eliminates synthetic shadow keys and table splitting. In EF Core 11, TPC hierarchies with a JSON complex property on an abstract base type fail (issue #39814—map to columns instead). |
| **Owned Entities (`[Owned]` / `OwnsOne` / `OwnsMany`)** | Dependent concepts requiring collections (`OwnsMany`) or table splitting when targeting older EF versions | **EF Core 2.0+** (EF Core 11 throws if the same owned instance is assigned to multiple navigations) | Tracked as entities with synthetic shadow keys; can generate unexpected table-splitting queries or tracking overhead. |
| **JSON Columns (`ToJson()`)** | Semi-structured document payloads, nested metadata, or variable aggregates | **EF Core 7+** (`OwnsOne().ToJson()`); **EF Core 10+** (`ComplexProperty().ToJson()`); **EF Core 11** adds TPT/TPC support, `HasIndex("Items[].Sku")`, and SQL Server `CREATE JSON INDEX` | Stores payload in a single native JSON column. In EF Core 11, `OwnsMany(...).ToJson()` without an explicit key is obsolete (`OwnedEntityMappedToJsonCollectionWarning`)—prefer `ComplexCollection(...).ToJson()`. |

### Global Query Filters (Multi-Tenancy & Soft Delete)

Configure query filters centrally in `OnModelCreating` to enforce soft delete and tenant boundaries automatically. In EF Core 10+, use **Named Query Filters** so soft-delete and multi-tenancy filters compose independently without overwriting each other:

```csharp
modelBuilder.Entity<Order>()
    .HasQueryFilter("SoftDeleteFilter", o => !o.IsDeleted)
    .HasQueryFilter("TenantFilter", o => o.TenantId == CurrentTenantId);
```

#### Caveats and Rules:
1. **Leaking tenant data via `IgnoreQueryFilters()`:** Never invoke parameterless `.IgnoreQueryFilters()` on client-facing queries for multi-tenant entities. In EF Core 10+, bypass only the soft-delete filter selectively via `.IgnoreQueryFilters(["SoftDeleteFilter"])` (on older EF Core versions, re-apply the tenant predicate manually). See `references/multi-tenancy.md` for full tenant isolation enforcement.
2. **Required navigation elimination (INNER JOIN trap):** If a relationship is configured as required (`IsRequired()` / non-nullable foreign key), EF Core generates an `INNER JOIN`. If the related child entity is soft-deleted or filtered out by a query filter, the `INNER JOIN` matches 0 rows and removes the entire parent entity from query results. To preserve the parent, configure the relationship as optional (`LEFT JOIN`) or account for filter cascades.
3. **Dynamic parameter resolution:** Ensure the filter references a property on the `DbContext` instance (e.g. `this.CurrentTenantId`), rather than capturing an external scoped service via `Expression.Constant`, which bakes the first tenant into EF's cached model permanently.
4. **Soft-delete unique index trap:** Global query filters do not filter database unique constraints—soft-deleted rows will still block re-creating a record with the same natural key. Use a filtered unique index matching the active database provider:
   - **PostgreSQL:** `.HasIndex(u => new { u.TenantId, u.Email }).IsUnique().HasFilter("\"IsDeleted\" = false")`
   - **SQL Server:** `.HasIndex(u => new { u.TenantId, u.Email }).IsUnique().HasFilter("[IsDeleted] = 0")`

---

## Querying

Design queries around the data actually needed.

- Prefer projection over loading full entities when only a subset is required.
- Use `AsNoTracking()` for read-only entity queries when tracking provides no value.
- Tracking is appropriate when the unit of work will modify loaded entities.
- Consider identity resolution when a no-tracking query materializes repeated references that need identity consistency.
- Avoid unnecessary `Include`; projection is often a better read model.
- Bound result sets.
- Filter and order before materialization.
- Avoid loading large collections into memory when the database can perform the operation.
- In EF Core 10+, use native `.LeftJoin(...)` / `.RightJoin(...)` LINQ operators instead of `GroupJoin` + `SelectMany` + `DefaultIfEmpty` boilerplate; EF Core 11 adds `.FullJoin(...)`, `MaxByAsync`/`MinByAsync`, `List<T>.Exists`, `EF.Functions.JsonPathExists()`, and `EF1004` (warns when synchronous `ToAsyncEnumerable()` is used instead of `AsAsyncEnumerable()`).
- **Vector columns (EF Core 11):** `SqlVector<T>` properties are excluded from default entity `SELECT` projections (use an explicit `.Select(...)` or `Metadata.IsAutoLoaded = true` when reading vectors back).
- **Lookup methods:** `FindAsync(id)` checks the local `ChangeTracker` before querying; `FirstOrDefaultAsync` emits `TOP(1)`/`LIMIT 1`; `SingleOrDefaultAsync` emits `TOP(2)`/`LIMIT 2` (unnecessary overhead on PK or unique-indexed lookups).
- **Parameterized collections (EF Core 10+):** EF Core 10+ defaults `.Contains()` collections to `ParameterTranslationMode.MultipleParameters` with parameter padding instead of `OPENJSON` (SQL Server 2025 compat level 170+ uses `JSON_CONTAINS` in EF Core 11). Large dynamic ID lists on SQL Server can hit the 2,100-parameter limit; override per-query with `EF.Parameter(ids)` (`OPENJSON`), `EF.MultipleParameters(ids)`, or `EF.Constant(ids)`.
- Inspect generated SQL when behavior or performance is uncertain.

Good read model:

```csharp
var users = await db.Users
    .AsNoTracking()
    .Where(x => x.IsActive)
    .OrderBy(x => x.Email)
    .Select(x => new UserDto(x.Id, x.Email))
    .ToListAsync(cancellationToken);
```

Anti-pattern:

```csharp
var users = await db.Users
    .Include(x => x.Profile)
    .ToListAsync(cancellationToken);

return users.Select(x => new UserDto(x.Id, x.Email));
```

The second form can load columns/rows that the endpoint never needs.

## Related data and query shape

Be deliberate about eager, explicit, and lazy loading. Lazy loading can hide database round trips and create N+1 behavior; do not enable it without understanding the trade-off.

When multiple collection relationships are included, evaluate whether a single query creates cartesian explosion. Split queries can help but introduce additional round trips and consistency implications: in EF Core 11, `AsSplitQuery()` prunes redundant to-one joins and `ORDER BY` keys, and **throws `DbQueryConcurrencyException`** if concurrent modifications break correlation between split statements (retry, wrap in a `Snapshot`/`Serializable` transaction, or use `AsSingleQuery()`).

Do not set `QuerySplittingBehavior.SplitQuery` globally or choose `AsSplitQuery()` / `AsSingleQuery()` as a universal rule; choose based on query shape, provider behavior, consistency needs, and measurement.

## Pagination

Bound collection queries and use deterministic ordering before pagination.

Offset pagination is simple and appropriate for many cases. For large datasets or frequently changing ordered data, use keyset/cursor pagination with a unique deterministic tie-breaker (e.g., `(CreatedAt, Id)`) and a matching `NOT NULL` composite index. Never pair keyset pagination with `CountAsync()` on large tables (it forces a full scan); fetch `pageSize + 1` rows to detect `hasNextPage`.

```csharp
var page = await db.Assets
    .AsNoTracking()
    .Where(x => x.OwnerId == ownerId)
    .OrderBy(x => x.Id)
    .Skip(offset)
    .Take(Math.Min(limit, 100))
    .Select(x => new AssetDto(x.Id, x.Name))
    .ToListAsync(cancellationToken);
```

Never construct SQL fragments from untrusted column names, filter expressions, or sort input.

## Efficient writes

For set-based changes where loading entities is unnecessary, consider `ExecuteUpdateAsync` or `ExecuteDeleteAsync`. In EF Core 10+, `ExecuteUpdateAsync` accepts regular (non-expression) lambdas for conditional property updates (`s => { if (updateName) s.SetProperty(u => u.Name, name); }`), and supports partial JSON column updates **only** on `ComplexProperty().ToJson()` (not legacy `OwnsOne().ToJson()`).

```csharp
await db.Assets
    .Where(x => x.IsArchived)
    .ExecuteDeleteAsync(cancellationToken);
```

These operations bypass normal entity tracking and `SaveChanges` behavior. Consider concurrency, interceptors, domain events, audit behavior, and other invariants before using them. For large deletions/updates, chunk in batches of 1,000–5,000 rows to avoid SQL Server lock escalation (~5,000 locks -> table lock).

Do not use bulk/set-based operations merely because they are newer or shorter.

## Writes and transactions

EF Core's `SaveChanges` transaction behavior is often sufficient for a single save operation. Use an explicit transaction when multiple database operations must commit atomically or a workflow spans multiple saves with shared transactional invariants.

Do not wrap every operation in an explicit transaction by habit.

If the configured provider uses transient-failure retries (`EnableRetryOnFailure()`), `BeginTransactionAsync()` throws `InvalidOperationException` unless wrapped in the execution strategy. Never place external HTTP/email side effects inside `strategy.ExecuteAsync` (retries re-run the delegate); for critical writes where a transient error during `COMMIT` leaves commit status unknown, use `ExecuteInTransactionAsync` with `verifySucceeded`:

```csharp
var strategy = db.Database.CreateExecutionStrategy();
await strategy.ExecuteInTransactionAsync(
    db,
    operation: (context, ct) =>
        context.SaveChangesAsync(acceptAllChangesOnSuccess: false, ct),
    verifySucceeded: (context, ct) =>
        context.Orders.AsNoTracking().AnyAsync(o => o.IdempotencyKey == key, ct));

db.ChangeTracker.AcceptAllChanges();
```

### Transactional Outbox Pattern
Avoid dual-write race conditions when mutating relational state and emitting messages to an external broker by persisting outbox records in the same `SaveChangesAsync()` transaction as your domain changes. See `references/messaging.md` for implementation selection (Native EF Core Outbox, Wolverine `IDbContextOutbox<T>`, or legacy MassTransit v8.x).

## Concurrency

Prefer optimistic concurrency when appropriate. Configure a concurrency token/version and handle `DbUpdateConcurrencyException` intentionally.

```csharp
try
{
    await db.SaveChangesAsync(cancellationToken);
}
catch (DbUpdateConcurrencyException)
{
    // Translate according to application semantics; do not silently overwrite newer state.
}
```

Do not silently retry or overwrite conflicting state without understanding the business semantics.

## Migrations & Compiled Models

- **CLI-only generation:** Always create, remove, and regenerate migrations and compiled models via the EF Core CLI (`dotnet ef migrations add`, `dotnet ef migrations remove` — supports `--offline` and `--connection` in EF 11, `dotnet ef dbcontext optimize`, or `dotnet ef database update <Name> --add` for single-step scaffolding/apply). EF Core 11 records `LastMigrationId` in `*ModelSnapshot.cs` to surface branch divergence, uses file-scoped namespaces, and prefixes migration class names with `_<MigrationId>_` (suppress `CA1707` for `[Migrations/*.cs]` in `.editorconfig` if `TreatWarningsAsErrors` is enabled). Never hand-write or manually edit `*ModelSnapshot.cs`, `*.Designer.cs`, or compiled model files; the only valid manual edit to generated output is adding `migrationBuilder.Sql(...)` / `suppressTransaction: true` inside a generated migration's `Up`/`Down` for lock-safe DDL or data scripts.
- **Migrations & relationships:** Never apply `Database.Migrate()` at startup across multi-instance deployments (EF Core 11 also throws by default when no migrations exist); use idempotent SQL scripts or migration bundles (`dotnet ef migrations bundle` supports Central Package Management in EF Core 11). For legacy schemas without FKs, use `.ExcludeForeignKeyFromMigrations()` or `.IsConstrained(false)` (EF Core 11). See [Zero-Downtime Database Migrations](database-migrations.md) for Expand/Contract, lock-safe DDL, and chunked backfills.
- **Compiled models:** For large `DbContext` models, sub-second container cold starts, or Native AOT targets, generate compiled models via `dotnet ef dbcontext optimize`. In EF Core 11, `EFOptimizeContext` is removed—use `EFScaffoldModelStage` / `EFPrecompileQueriesStage` (automatic when `PublishAOT=true`).

## Raw SQL

LINQ should be the default when it expresses the query clearly and efficiently. Raw SQL is appropriate for database-specific functionality, query shapes EF cannot express well, or measured performance requirements.

Always parameterize values:

```csharp
var rows = await db.Assets
    .FromSql($"SELECT * FROM Assets WHERE OwnerId = {ownerId}")
    .ToListAsync(cancellationToken);
```

Do not concatenate untrusted input into SQL or identifiers. Never pass an interpolated string to `FromSqlRaw($"...")` (C# evaluates it before EF Core sees it -> SQL injection; use `FromSql($"...")` or `FromSqlRaw` with `{0}` placeholders). If dynamic identifiers are required, use a strict allow-list rather than treating them as ordinary parameter values.

**`SqlQuery<T>` vs. Dapper:** Default to EF Core (`AsNoTracking` projections, or `db.Database.SqlQuery<T>($"...")` for unmapped DTOs) to keep a single DI, transaction, interceptor, and OpenTelemetry pipeline. Introduce Dapper / `Dapper.AOT` only when profiling proves EF materialization/allocation is a bottleneck or when multi-result-set stored procedures (`QueryMultiple`) or dynamic column schemas require it.

## Interceptors and conversions

Interceptors, value converters, conventions, and save/query hooks are powerful. Use them for cross-cutting persistence behavior that genuinely belongs at the persistence boundary.

- **Audit fields (`SaveChangesInterceptor`):** Populate `CreatedAtUtc`, `UpdatedAtUtc`, and `CreatedBy` automatically in a `SaveChangesInterceptor` (`SavingChanges` / `SavingChangesAsync`). Source timestamps from an injected `TimeProvider` and store them as UTC `DateTimeOffset`.

Avoid hiding significant business behavior inside persistence hooks where control flow becomes difficult to reason about.

## Testing

Test persistence behavior that depends on relational semantics against a relational provider when practical. In-memory substitutes are not equivalent to a real relational database.

Prefer focused integration tests for mappings/constraints, important queries, transactions, concurrency, and migration/schema compatibility.

## EF Core anti-patterns

❌ Reusing one `DbContext` concurrently across tasks.

❌ Loading full entities and large navigation graphs when a projection would suffice.

❌ Lazy loading in code where query count is not observable or controlled.

❌ Unbounded `ToListAsync()` on collection endpoints.

❌ Generic repository wrappers that merely rename EF Core APIs.

❌ Raw SQL built by string concatenation.

❌ Explicit transactions around every operation without a transactional requirement.

❌ `ExecuteUpdate`/`ExecuteDelete` without considering tracking, auditing, domain events, or concurrency implications.

❌ Hand-writing or manually editing EF Core generated files (`*ModelSnapshot.cs`, `*.Designer.cs`, or compiled models) instead of using `dotnet ef` CLI commands.

## Performance checklist

1. Measure the actual operation.
2. Inspect query count and generated SQL.
3. Check indexes and execution plans when appropriate (`EXPLAIN (ANALYZE, BUFFERS)` on PostgreSQL — `BUFFERS` is on by default in PG 18 — plus `pg_stat_statements` or SQL Server Query Store). On PostgreSQL, check for the 5-execution generic-plan cliff on skewed parameters (`SET LOCAL plan_cache_mode = 'force_custom_plan'`, inspect via `EXPLAIN (GENERIC_PLAN)`).
4. Reduce unnecessary columns and rows.
5. Check tracking/materialization costs.
6. Look for N+1 queries and cartesian explosion.
7. Check pagination and result bounds.
8. Consider database-side computation before materialization.
9. Re-measure after the smallest useful change.

Do not add compiled queries, caching, raw SQL, or other optimizations without evidence that they address a real bottleneck.
