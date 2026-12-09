# Concurrency & Synchronization Engineering

Use this reference when coordinating asynchronous work, in-process locking, parallel pipelines, database concurrency, or distributed synchronization in modern .NET.

---

## 1. In-Process Synchronization

### Synchronous Mutual Exclusion: `System.Threading.Lock` (.NET 9+)
For synchronous critical sections (no `await` inside), prefer `private readonly Lock _gate = new();` over `object` (`lock (_gate)` lowers to `EnterScope()`). Never type the field as `object`—doing so falls back to `Monitor`.

### Async Mutual Exclusion: `SemaphoreSlim`
Standard `lock` blocks the thread and cannot be used across `await` boundaries. Always use `SemaphoreSlim(1, 1)` with a strict `try/finally` pattern to prevent permanent deadlocks:

```csharp
public sealed class ResourceGate : IDisposable
{
    private readonly SemaphoreSlim _gate = new(1, 1);

    public async Task AccessAsync(CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            // Critical section across await boundaries
            await PerformExclusiveWorkAsync(ct);
        }
        finally
        {
            _gate.Release();
        }
    }

    public void Dispose() => _gate.Dispose();
}
```

### Keyed / Per-Resource Locking
Locking the entire method blocks unrelated requests. When synchronizing operations on a specific entity (e.g. per `customerId` or `orderId`), lock on the entity key.

> [!WARNING]
> **Keyed Lock Dictionary Memory Leak & Race Conditions:**
> Storing raw `SemaphoreSlim` in a `ConcurrentDictionary<string, SemaphoreSlim>` without reference-counted eviction leaks memory indefinitely as new keys accumulate.
> Naively removing semaphores in `finally` causes concurrency races where a waiter holds an evicted instance while a new thread instantiates another, breaking mutual exclusion.
> In production, use a battle-tested reference-counting library like **`AsyncKeyedLock`**:

```csharp
// Using AsyncKeyedLock (NuGet: AsyncKeyedLock)
public sealed class OrderProcessingService(AsyncKeyedLocker<string> locker)
{
    public async Task ProcessOrderAsync(string orderId, CancellationToken ct)
    {
        // Automatically manages reference count and safely disposes/evicts semaphore when waiters reach 0
        using (await locker.LockAsync(orderId, ct).ConfigureAwait(false))
        {
            await ExecuteOrderCriticalSectionAsync(orderId, ct);
        }
    }
}
```

### Lock-Free Thread Safety: `Interlocked`
For atomic numeric operations and flags, use `Interlocked` instead of locks:

```csharp
private long _processedCount;
private int _isRunning; // 0 = false, 1 = true

public void RecordItem() => Interlocked.Increment(ref _processedCount);

public bool TryStart() => Interlocked.CompareExchange(ref _isRunning, 1, 0) == 0;
```

---

## 2. Async Execution & Thread Pool Safety

### Bounded Parallelism: `Parallel.ForEachAsync`
Never use `Parallel.ForEach` over `async` lambdas; it spawns unawaited tasks and overloads the thread pool. Use `Parallel.ForEachAsync` and always set `MaxDegreeOfParallelism`:

```csharp
var options = new ParallelOptions
{
    MaxDegreeOfParallelism = Math.Min(Environment.ProcessorCount, 8),
    CancellationToken = ct
};

await Parallel.ForEachAsync(items, options, async (item, token) =>
{
    await ProcessItemAsync(item, token);
});
```

### Antipattern: `Task.Run` in ASP.NET Core Request Handlers
❌ **Never wrap asynchronous I/O in `Task.Run` inside an ASP.NET Core request.** It consumes two threads for one operation (one waiting on the task, one executing it) and starves the thread pool under load. Directly `await` the asynchronous method.

### Antipattern: `DbContext` Concurrent Access
❌ **Never share a single `DbContext` instance across multiple tasks or threads.** `DbContext` is not thread-safe. Concurrent access causes `InvalidOperationException` or silent query state corruption. When processing items concurrently, create a separate `IServiceScope` and `DbContext` per task.

---

## 3. Database Concurrency: Optimistic Locking

To prevent lost updates when multiple users edit the same entity concurrently, configure an optimistic concurrency token.

### Provider-Specific Concurrency Tokens

- **SQL Server (`rowversion` / `byte[]`):**
  Uses a hidden 8-byte binary counter auto-incremented by the engine on every row update:
  ```csharp
  public sealed class Order
  {
      public Guid Id { get; init; }
      public decimal TotalAmount { get; set; }

      [Timestamp]
      public byte[] RowVersion { get; set; } = []; // C# 12+
  }
  ```

- **PostgreSQL (`xmin` / `uint`):**
  PostgreSQL uses the internal transaction ID system column `xmin` (unsigned 32-bit integer). Do not use `byte[]`:
  ```csharp
  public sealed class Order
  {
      public Guid Id { get; init; }
      public decimal TotalAmount { get; set; }

      // Mapped to Postgres system column 'xmin'
      [Timestamp]
      public uint Version { get; set; }
  }

  ```

  Npgsql maps the `uint` property marked `[Timestamp]` to `xmin`. The fluent alternative is `.Property(o => o.Version).IsRowVersion()`; use one mapping style supported by the installed provider.

  > [!NOTE]
  > **`xmin` caveats:** `xmin` changes on *any* tuple write (triggers, background jobs -> false-positive conflicts), is cluster-local and non-monotonic across `pg_dump`/`pg_restore`, and is **not** automatically checked or incremented by `ExecuteUpdateAsync`. For `ExecuteUpdateAsync` optimistic concurrency or disconnected HTTP ETags, use an explicit `int`/`long` `Version` column (and set `entry.Property(e => e.Version).OriginalValue = clientToken` before `SaveChangesAsync`, otherwise EF checks the freshly loaded DB value).

### Handling `DbUpdateConcurrencyException`
```csharp
try
{
    await dbContext.SaveChangesAsync(ct);
}
catch (DbUpdateConcurrencyException ex)
{
    // The record was modified or deleted by another transaction since it was loaded
    var entry = ex.Entries.Single();
    var databaseValues = await entry.GetDatabaseValuesAsync(ct);

    if (databaseValues is null)
    {
        throw new EntityDeletedConflictException("The entity was deleted by another process.");
    }

    throw new ConcurrencyConflictException("The entity was updated by another process. Please refresh and retry.");
}
```

---

## 4. Database Transactions, Isolation Levels & Upsert Safety

- **Never make external HTTP/gRPC/broker calls inside an open DB transaction:** Holding a transaction open across network I/O amplifies deadlocks (`40P01` / `1205`), exhausts connection pools, and stalls PostgreSQL's `xmin` horizon so `VACUUM` cannot reclaim dead tuples. Call external APIs before opening the transaction or use the Transactional Outbox (`references/messaging.md`). On PostgreSQL, enforce `idle_in_transaction_session_timeout` and PostgreSQL 17+ `transaction_timeout` (`SQLSTATE 25P04`) as server-side circuit breakers.
- **Deterministic lock ordering:** When updating or locking multiple rows (`SELECT ... FOR UPDATE`), sort entity/row IDs deterministically (e.g., ascending PK) before issuing writes to prevent circular deadlocks.
- **Isolation levels:**
  - **SQL Server:** Default `READ COMMITTED` uses blocking shared locks (readers block writers). Enable **`READ_COMMITTED_SNAPSHOT ON` (RCSI)** by default on new OLTP databases instead of reaching for `WITH (NOLOCK)` (dirty/skipped/duplicate reads); when retrofitting legacy DBs, validate `tempdb` sizing and test code that relied on shared read locks.
  - **PostgreSQL:** `READ COMMITTED` still allows multi-statement lost updates and write skew. Any transaction using `RepeatableRead` or `Serializable` **must** run inside an application retry loop with backoff + jitter on **`SQLSTATE 40001`** (`serialization_failure`).
- **Upsert concurrency traps:**
  - **PostgreSQL:** Prefer `INSERT ... ON CONFLICT DO NOTHING / DO UPDATE` over `MERGE` for high-concurrency upserts (`ON CONFLICT` handles unique-key races atomically).
  - **SQL Server:** `MERGE` is **not** atomic against concurrent inserts without `WITH (HOLDLOCK)`; either include `WITH (HOLDLOCK)` or use an explicit `UPDATE WITH (ROWLOCK, UPDLOCK, HOLDLOCK)` followed by `IF @@ROWCOUNT = 0 INSERT` inside a transaction.

---

## 5. Distributed Concurrency: PostgreSQL Advisory Locks

When synchronizing across multiple application instances (without introducing an external distributed lock service), use PostgreSQL transaction-scoped advisory locks:

```csharp
public sealed class DistributedTaskCoordinator(AppDbContext db)
{
    public async Task<bool> TryExecuteExclusiveAsync(long lockId, Func<CancellationToken, Task> task, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);

        // Lock shares the DbContext connection and releases automatically on commit/rollback
        var acquired = await db.Database
            .SqlQuery<bool>($"SELECT pg_try_advisory_xact_lock({lockId}) AS \"Value\"")
            .SingleAsync(ct);
        if (!acquired)
        {
            return false; // Another node is currently executing this task
        }

        await task(ct);
        await transaction.CommitAsync(ct);
        return true;
    }
}
```

---

## 6. Concurrency Review Checklist

- [ ] Every `SemaphoreSlim.WaitAsync()` is immediately followed by a `try ... finally { semaphore.Release(); }`.
- [ ] No `Parallel.ForEach` takes an `async` lambda; `Parallel.ForEachAsync` is used with explicit `MaxDegreeOfParallelism`.
- [ ] `DbContext` is not accessed concurrently by multiple unawaited tasks.
- [ ] Database entities with concurrent write risk have concurrency tokens (`[Timestamp]`/`IsRowVersion()` or explicit `Version` when using `ExecuteUpdateAsync`/ETags).
- [ ] Open DB transactions never perform external HTTP/broker I/O, and multi-row writes/locks acquire IDs in deterministic order.
- [ ] SQL Server OLTP DBs use `READ_COMMITTED_SNAPSHOT ON` (never `NOLOCK`), and PostgreSQL `RepeatableRead`/`Serializable` transactions retry on `SQLSTATE 40001`.
- [ ] Distributed critical sections use transactional advisory locks or database unique constraints.
