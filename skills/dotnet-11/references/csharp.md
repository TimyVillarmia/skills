# Modern C# Engineering

Use this reference for C# 15 specifics, nullability invariants, async/stream rules, formatting/IDs, and Native AOT `System.Text.Json` source generation. For general syntax or version-specific details, query `microsoft_docs_search(query="what's new in C# 15")`.

## Version awareness

Verify `<TargetFramework>` and `<LangVersion>` first, and match syntax to the project's effective language version while keeping runtime APIs distinct from C# language features.

## C# 15 specifics

- **Union types (`union`):** Use `public union Pet(Cat, Dog, Bird);` when a value can be one of several closed case types; unions provide implicit conversions from each case type and compiler-checked exhaustive `switch` expressions without a default arm. Note that a standard `union` lowers to a `struct` holding a single `object?` field, so value-type cases (`int`, `Guid`, `record struct`) box on assignment—negligible behind `async` I/O handlers, but on measured CPU/allocation hot paths avoid value-type cases or implement a custom `[Union]` struct with `TryGetValue` accessors.
- **Closed hierarchies (`closed`):** Apply `closed` to a base class or record (`public closed record class GateState;`) to restrict direct derivation to the declaring assembly (implicitly `abstract`), enabling exhaustive `switch` expressions. Derivation is non-transitive unless intermediate descendants are also marked `closed`.
- **Collection expression arguments:** Pass constructor/factory arguments (capacity, comparers) as the first element via `with(...)`, e.g. `List<string> names = [with(capacity: values.Length * 2), .. values];` or `HashSet<string> set = [with(StringComparer.OrdinalIgnoreCase), "a", "b"];`.
- **Extension indexers:** Declare `public int this[int index] => ...` inside an `extension(IEnumerable<int> sequence)` block (requires a named receiver parameter).
- **Labeled `break` and `continue`:** Label enclosing loops or `switch` statements (`outer: for (...) { ... break outer; continue outer; }`) instead of boolean flags or `goto` (`IDE0410`).
- **Non-virtual static interface members on older runtimes:** Static helper methods on interfaces are supported even on target runtimes without default interface implementation support (`static abstract`/`static virtual` still require runtime support).
- **Memory safety (preview only):** `unsafe(expression)`, `safe` contextual keyword, and pointer declaration/pinning relaxations require `<LangVersion>preview</LangVersion>` and `updated-memory-safety-rules`; do not use in standard C# 15 projects unless explicitly opted in.

## C# 14+ baseline

- **`field` keyword:** Use `field` in property accessors to avoid boilerplate backing fields (`set => field = value.Trim();`). If an existing class already has a member named `field`, disambiguate inside accessors with `@field` or `this.field`.
- **Extension blocks:** Use `extension(Order order) { ... }` when grouping several related extension members for one type improves discoverability (`extension` blocks cannot declare instance fields or static state). Keep isolated extensions as ordinary static methods.
- **Null-conditional assignment & spans:** Use `customer?.LastOrder = order;` for conditional assignment and implicit collection/array-to-span conversions (`ReadOnlySpan<int> span = [1, 2, 3];`) when they clarify intent.

## Collections & hot-path lookups

- Use `ToFrozenDictionary()` and `ToFrozenSet()` (`System.Collections.Frozen`, .NET 8+) for immutable lookup tables built once at startup.
- Use `SearchValues<T>` (.NET 8/9+) for vectorized character, byte, or substring matching.
- Use `[LoggerMessage]` source generation rather than string interpolation or un-templated `ILogger` calls on hot paths.

## Nullability invariants

- Treat nullable reference types as part of the type contract: model optional values with `T?` and enforce non-null invariants at boundaries instead of scattering `!`.
- Use nullability attributes (`[NotNullWhen(true)]`, `[MemberNotNull(nameof(_field))]`) on helper/guard methods and `ArgumentNullException.ThrowIfNull(...)` rather than silencing warnings with `!`.

## Async & streams

- Return `Task` by default; use `ValueTask` only when profiling or an API contract proves `Task` allocation is a bottleneck. On `net11.0`, Runtime Async is GA without `<EnablePreviewFeatures>true</EnablePreviewFeatures>`, providing lower async overhead and cleaner stack traces.
- Return `IAsyncEnumerable<T>` when consumers benefit from streaming rather than materializing the full sequence, and propagate `CancellationToken` (`[EnumeratorCancellation]`) through async boundaries.
- Await async I/O end-to-end and attach explicit lifetime/error boundaries to background work (avoid `.Result`, `.Wait()`, or `Task.Run` over async I/O).

## Formatting, time, and IDs

- **Culture-invariant machine data:** Always pass `CultureInfo.InvariantCulture` (or explicit `IFormatProvider`) when parsing or formatting machine-readable numbers, dates, logs, headers, CSV, or JSON.
- **Time:** Prefer `DateTimeOffset` (stored in UTC) over `DateTime` for instants/timestamps; use `DateOnly` and `TimeOnly` for calendar dates and wall-clock times; obtain current time via `TimeProvider`.
- **Identifiers:** Prefer `Guid.CreateVersion7()` (.NET 9+) over `Guid.NewGuid()` for time-ordered entity or correlation identifiers.

## `System.Text.Json` Source Generation & Native AOT

When targeting Native AOT (`<PublishAot>true</PublishAot>`) or eliminating reflection overhead:

```csharp
[JsonSourceGenerationOptions(
    WriteIndented = false,
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(CreateOrderRequest))]
[JsonSerializable(typeof(OrderResponse))]
public sealed partial class AppJsonSerializerContext : JsonSerializerContext
{
}

// Register in Program.cs:
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJsonSerializerContext.Default);
});
```

- **Use compile-time static types and source generators:** Prefer static generic constraints and source generators (`[GeneratedRegex]`, `[LoggerMessage]`, `[OptionsValidator]`, `Riok.Mapperly`) over `Assembly.Load`, `Activator.CreateInstance`, or unconstrained `MakeGenericType`.
- **.NET 11 `System.Text.Json` additions:** C# and F# unions are supported natively (`JsonTypeInfoKind.Union`; disambiguate overlapping shapes with `[JsonUnion]`); stream JSON Lines (JSONL) via `JsonSerializer.SerializeAsyncEnumerable`; omitted `init`-only properties now retain their property-initializer defaults; and `[JsonExtensionData]` supports `IReadOnlyDictionary<TKey, TValue>`.
- **Resolve trim warnings at compile time:** Fix `IL2026` (`RequiresUnreferencedCode`) and `IL3050` (`RequiresDynamicCode`) at the source rather than suppressing them.
