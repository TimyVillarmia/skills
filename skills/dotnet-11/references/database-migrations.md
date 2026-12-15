# Zero-Downtime Database Migrations & Schema Evolution

Use this reference when designing, applying, or reviewing database schema changes, migrations, and index operations in production .NET applications.

---

## 1. The Expand / Contract (Parallel Run) Pattern

During a rolling deployment or blue/green release, old (v1) and new (v2) application instances run simultaneously. **Never rename, delete, or alter column types in a single migration.** Apply the 3-phase Expand/Contract pattern:

```text
Release N (Expand)     -> Release N+1 (Dual-Write/Backfill) -> Release N+2 (Contract)
├── Add new column        ├── App writes to Old & New          ├── App reads/writes New only
└── Keep old column       └── Background backfill old data     └── Drop old column & constraints
```

### Example: Renaming `FullName` to `DisplayName`

#### Phase 1: Expand (Release 1)
Add the new column as **nullable** in the database. Do not touch the old column:
```csharp
migrationBuilder.AddColumn<string>(
    name: "DisplayName",
    table: "Users",
    nullable: true);
```

#### Phase 2: Dual-Write & Backfill (Release 2)
Update the application code to write to both columns and fall back to the old column on read:
```csharp
// Read: Prefer new column, fallback to old
public string EffectiveDisplayName => DisplayName ?? FullName;

// Write: Populate both mapped columns on insert/update
user.FullName = request.DisplayName;
user.DisplayName = request.DisplayName;
```
Run a background batch script to backfill existing historical records (see Section 4).

#### Phase 3: Contract (Release 3)
Switch the application to read and write **only** to the new column. Remove old property from C# entity. Drop the old column in a final migration:
```csharp
migrationBuilder.DropColumn(
    name: "FullName",
    table: "Users");
```

---

## 2. Lock-Safe DDL Recipes

DDL operations that lock entire tables with an `ACCESS EXCLUSIVE` lock cause connection pool exhaustion and downtime.

### PostgreSQL: Concurrent Index Creation
Standard `CREATE INDEX` locks the table against writes. Use `CREATE INDEX CONCURRENTLY` and disable EF Core's enclosing transaction:

```csharp
public partial class AddUserEmailIndex : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // 1. Must suppress transaction: CONCURRENTLY cannot run inside a transaction block
        migrationBuilder.Sql(
            "CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_users_email ON \"Users\" (\"Email\");",
            suppressTransaction: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            "DROP INDEX CONCURRENTLY IF EXISTS ix_users_email;",
            suppressTransaction: true);
    }
}
```

- **Isolate `suppressTransaction: true`:** Put each concurrent index operation in its own dedicated migration. Because it runs non-atomically, a later statement failing in the same migration leaves the index created without an `__EFMigrationsHistory` row.
- **Clean up `INVALID` indexes:** If `CREATE INDEX CONCURRENTLY` fails (deadlock, `statement_timeout`, unique violation), PostgreSQL leaves an `INVALID` index (`pg_index.indisvalid = false`) that the planner ignores while every `INSERT`/`UPDATE` still pays write overhead. Audit with `SELECT c.relname, i.relname FROM pg_index ind JOIN pg_class c ON c.oid = ind.indrelid JOIN pg_class i ON i.oid = ind.indexrelid WHERE NOT ind.indisvalid;` and remove with `DROP INDEX CONCURRENTLY` (never bare `DROP INDEX`).

### PostgreSQL: `lock_timeout` & `statement_timeout`
An `ALTER TABLE` waiting for `ACCESS EXCLUSIVE` behind a long `SELECT` enters PostgreSQL's FIFO lock queue and **blocks all subsequent reads and writes**, exhausting the connection pool. Because `lock_timeout` defaults to `0` (infinite):

- Set `SET LOCAL lock_timeout = '2s';` (paired with `statement_timeout`) in DDL migrations and wrap deployment execution in a retry loop with backoff on **`SQLSTATE 55P03`** (`lock_not_available`).
- Avoid in-place `AlterColumn` type changes (e.g., `int` -> `bigint`, narrowing `varchar`) on large tables—they rewrite the table under `ACCESS EXCLUSIVE`; use Expand/Contract instead.

### PostgreSQL: Zero-Downtime `NOT NULL`
- **PostgreSQL 18+:** Use native `NOT NULL NOT VALID` (first-class `pg_constraint` entry, instant metadata lock):
  ```sql
  ALTER TABLE "Users" ADD CONSTRAINT ck_users_email_nn NOT NULL "Email" NOT VALID;
  -- Chunked backfill of NULL rows, then validate under SHARE UPDATE EXCLUSIVE:
  ALTER TABLE "Users" VALIDATE CONSTRAINT ck_users_email_nn;
  ```
- **PostgreSQL 12–17:** Add `CHECK ("Email" IS NOT NULL) NOT VALID`, backfill in chunks, `VALIDATE CONSTRAINT`, run `ALTER TABLE "Users" ALTER COLUMN "Email" SET NOT NULL;` (metadata-only once validated), then drop the temporary `CHECK` constraint.

### PostgreSQL: Non-Blocking Foreign Keys
Add the foreign key as `NOT VALID`, commit that migration, then validate in a separate migration invocation. PostgreSQL retains the strongest acquired lock until commit; putting both statements in one transaction blocks writers throughout validation.

```csharp
// Migration A: acquire SHARE ROW EXCLUSIVE without scanning existing rows.
migrationBuilder.Sql(
    "ALTER TABLE \"Orders\" ADD CONSTRAINT fk_orders_customer " +
    "FOREIGN KEY (\"CustomerId\") REFERENCES \"Customers\" (\"Id\") NOT VALID;");
```

Apply migration A to its target and let that invocation commit before applying migration B. Two migration classes submitted together can still share an outer transaction. Configure deployment lock timeouts/retries because adding the constraint can wait behind existing transactions.

```csharp
// Migration B: validate under SHARE UPDATE EXCLUSIVE after A has committed.
// Ordinary reads/writes can proceed; conflicting DDL may still wait.
migrationBuilder.Sql(
    "ALTER TABLE \"Orders\" VALIDATE CONSTRAINT fk_orders_customer;");
```

### SQL Server: Online Index Creation
In SQL Server Enterprise, specify `ONLINE = ON` where supported:
```csharp
migrationBuilder.Sql(
    "CREATE NONCLUSTERED INDEX IX_Orders_CustomerId ON Orders (CustomerId) WITH (ONLINE = ON);");
```

---

## 3. Production Migration Deployment

> [!IMPORTANT]
> **CLI-generated migrations only:** Always generate and remove migrations with `dotnet ef migrations add` / `dotnet ef migrations remove`—never hand-write `*ModelSnapshot.cs` or `*.Designer.cs`. Only edit `Up`/`Down` in a generated migration when adding `migrationBuilder.Sql(...)` or `suppressTransaction: true`.
>
> **EF Core 9+ `PendingModelChangesWarning`:** Throws by default if the model snapshot drifts (commonly from non-deterministic `HasData()` such as `Guid.NewGuid()` or `DateTime.UtcNow`). Move seed data to `UseSeeding` / `UseAsyncSeeding` and gate CI with `dotnet ef migrations has-pending-model-changes`.

❌ **Antipattern:** Never call `context.Database.Migrate()` or `Database.EnsureCreated()` in application startup code (`Program.cs`). Multi-pod deployments cause startup races, deadlocks, and require application containers to hold high-privilege DDL credentials.

### Recommended Approaches

#### 1. Idempotent SQL Scripts (CI/CD Pipeline)
Generate idempotent migration scripts during the build stage and apply them via deployment pipeline:
```bash
dotnet ef migrations script --idempotent --output migrate.sql --project src/MyProject
```
The script uses `IF NOT EXISTS` checks against the `__EFMigrationsHistory` table and runs safely on any environment.

> [!WARNING]
> **`--idempotent` is incompatible with PostgreSQL `CREATE INDEX CONCURRENTLY`:** Npgsql wraps `--idempotent` migration bodies in `DO $EF$ ... END $EF$;` blocks (implicit transactions), which fail with `SQLSTATE 25001` even when `suppressTransaction: true` is set. Use **Migration Bundles** (`dotnet ef migrations bundle`) or isolated non-idempotent SQL / DbUp / FluentMigrator for concurrent DDL.

#### 2. Migration Bundles (Containers & Kubernetes)
Compile migrations into a standalone, self-executing binary:
```bash
dotnet ef migrations bundle --self-contained -r linux-x64 -o ./efbundle
```
Run `./efbundle` as an independent Kubernetes `Job` or init container prior to rolling out new application pods.

---

## 4. High-Performance Bulk Backfills

❌ **Never use EF Core `SaveChanges()` to backfill large datasets.** Loading 500,000 tracked entities into memory causes out-of-memory crashes and transaction log overflow.

### Batched Updates with Committed Transaction Boundaries
> [!CAUTION]
> In PostgreSQL, a standard `DO $$ ... $$` block runs inside **one single transaction** regardless of loops or sleeps. It holds locks and accumulates undo across all iterations.
> To release locks and allow WAL recycling between batches, use a `PROCEDURE` with an explicit `COMMIT` inside the loop, or batch from application code.

```sql
CREATE OR REPLACE PROCEDURE backfill_user_display_names(batch_size INT DEFAULT 5000)
LANGUAGE plpgsql
AS $$
DECLARE
    rows_updated INT;
BEGIN
    LOOP
        UPDATE "Users"
        SET "DisplayName" = "FullName"
        WHERE "Id" IN (
            SELECT "Id" FROM "Users"
            WHERE "DisplayName" IS NULL AND "FullName" IS NOT NULL
            LIMIT batch_size
        );

        GET DIAGNOSTICS rows_updated = ROW_COUNT;
        EXIT WHEN rows_updated = 0;

        -- Essential: commits progress and releases row/table locks per batch
        COMMIT;
    END LOOP;
END;
$$;

CALL backfill_user_display_names(5000);
DROP PROCEDURE backfill_user_display_names;
```

Run `CALL` at the top level outside an explicit/ambient transaction. An EF migration transaction or a client transaction wrapping the call prevents the procedure's internal commits.

Alternatively, orchestrate chunked updates from a background worker using `ExecuteUpdateAsync` to commit each chunk independently:

```csharp
while (!ct.IsCancellationRequested)
{
    var ids = await db.Users
        .AsNoTracking()
        .Where(u => u.DisplayName == null && u.FullName != null)
        .OrderBy(u => u.Id)
        .Select(u => u.Id)
        .Take(5000)
        .ToListAsync(ct);

    if (ids.Count == 0) break;

    await db.Users
        .Where(u => ids.Contains(u.Id))
        .ExecuteUpdateAsync(s => s.SetProperty(u => u.DisplayName, u => u.FullName), ct);

    await Task.Delay(100, ct); // Yield to other database traffic
}
```

---

## 5. Zero-Downtime Pre-Deployment Checklist

- [ ] Does this change rename or drop a column? If yes, split into Expand and Contract releases.
- [ ] Are new non-nullable columns added with default values or introduced as nullable first?
- [ ] Does index creation use `CONCURRENTLY` (Postgres) or `ONLINE = ON` (SQL Server)?
- [ ] Is `suppressTransaction: true` isolated in its own migration and applied via Migration Bundles (`dotnet ef migrations bundle`, which supports Central Package Management in EF Core 11) or non-idempotent SQL (never `--idempotent` on Postgres)?
- [ ] Are Postgres DDL migrations guarded with `SET LOCAL lock_timeout` + `55P03` retry and checked for `INVALID` indexes (`NOT pg_index.indisvalid`)?
- [ ] Is `context.Database.Migrate()` absent from application startup (`Program.cs`)? (EF Core 11 also throws by default if `Migrate()` runs with no migrations.)
- [ ] Are EF Core 11 `LastMigrationId` snapshot conflicts resolved cleanly on branch merges, and is `CA1707` suppressed for `[Migrations/*.cs]` in `.editorconfig` if `TreatWarningsAsErrors` is enabled?
- [ ] Are bulk backfills chunked in small batches rather than loading tracked EF entities?
