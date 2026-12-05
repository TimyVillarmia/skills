#!/usr/bin/env python3
"""Deterministic grader for the 25 programmatic assertions in skills/dotnet/evals/evals.json."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Callable

CheckFn = Callable[[str], tuple[bool, str]]

EVAL_DIR_NAMES = {
    1: "eval-1-packages-slice",
    2: "eval-2-minimal-api-openapi",
    3: "eval-3-efcore-testing",
    4: "eval-4-background-worker",
    5: "eval-5-jwt-rbac",
    6: "eval-6-pr-review",
}


def _has(pattern: str, text: str, flags: int = re.IGNORECASE | re.MULTILINE) -> bool:
    return re.search(pattern, text, flags) is not None


def _all(checks: list[tuple[str, str]], text: str) -> tuple[bool, str]:
    missing = [label for label, pat in checks if not _has(pat, text)]
    if missing:
        return False, f"Missing: {', '.join(missing)}"
    return True, "All required patterns matched"


# --- Eval 1 (3 deterministic) ---

def eval1_no_commercial_packages(text: str) -> tuple[bool, str]:
    banned = re.findall(
        r"<Package(?:Version|Reference)\s+Include=\"(MediatR|AutoMapper|FluentAssertions|MassTransit)[^\"]*\"",
        text,
        re.IGNORECASE,
    )
    if banned:
        return False, f"Found commercial-watchlist package reference(s): {sorted(set(banned))}"
    return True, "Zero commercial-watchlist NuGet package references"


def eval1_mstest_mtp(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("MSTest.Sdk", r"MSTest\.Sdk"),
            ("Microsoft.Testing.Platform", r"Microsoft\.Testing\.Platform"),
        ],
        text,
    )


def eval1_timeprovider(text: str) -> tuple[bool, str]:
    if not _has(r"\bTimeProvider\b", text):
        return False, "Missing TimeProvider"
    # Allow DateTime.UtcNow only in prose warnings/comments; check C# code lines
    raw_calls = re.findall(r"^\s*(?!//).*?\bDateTime\.(?:Utc)?Now\b", text, re.MULTILINE)
    if raw_calls:
        return False, "Found direct DateTime.Now/UtcNow call in code"
    return True, "Uses TimeProvider without direct DateTime.Now/UtcNow"


# --- Eval 2 (5 deterministic) ---

def eval2_openapi_bearer(text: str) -> tuple[bool, str]:
    if _has(r"\.WithOpenApi\s*\(", text) or _has(r"\bSwashbuckle\b", text):
        # Ensure it's not only mentioned as a "do not use" note outside code
        code_blocks = "\n".join(re.findall(r"```(?:csharp|cs|xml)?\n(.*?)```", text, re.DOTALL))
        if _has(r"\.WithOpenApi\s*\(", code_blocks) or _has(r"Swashbuckle", code_blocks):
            return False, "Uses deprecated .WithOpenApi() or Swashbuckle in code"
    return _all(
        [
            ("AddOpenApi()", r"\bAddOpenApi\s*\("),
            ("Bearer security scheme", r"(?i)Bearer"),
            ("OpenAPI transformer", r"(?:AddDocumentTransformer|IOpenApiDocumentTransformer)"),
        ],
        text,
    )


def eval2_scalar(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("MapScalarApiReference", r"\bMapScalarApiReference\b"),
            ("ProxyUrl = null", r"ProxyUrl\s*=\s*null"),
            ("AllowAnonymous()", r"\.AllowAnonymous\s*\(\s*\)"),
        ],
        text,
    )


def eval2_error_handling(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("AddProblemDetails()", r"\bAddProblemDetails\s*\("),
            ("IExceptionHandler", r"\bIExceptionHandler\b"),
            ("UseStatusCodePages()", r"\bUseStatusCodePages\s*\("),
        ],
        text,
    )


def eval2_validation_endpoints(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("AddValidation()", r"\bAddValidation\s*\("),
            ("MapApiEndpoints()", r"\bMapApiEndpoints\s*\("),
        ],
        text,
    )


def eval2_no_startup_migrate(text: str) -> tuple[bool, str]:
    code_blocks = "\n".join(re.findall(r"```(?:csharp|cs)?\n(.*?)```", text, re.DOTALL))
    if _has(r"\.Database\.Migrate(?:Async)?\s*\(", code_blocks):
        return False, "Calls Database.Migrate/MigrateAsync in startup code"
    return True, "No Database.Migrate/MigrateAsync in startup code"


# --- Eval 3 (5 deterministic) ---

def eval3_tenant_filter_interceptor(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("HasQueryFilter(\"TenantFilter\", ...)", r"HasQueryFilter\s*\(\s*\"TenantFilter\""),
            ("SaveChangesInterceptor", r"\bSaveChangesInterceptor\b"),
        ],
        text,
    )


def eval3_out_of_band_migrations(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("efbundle / migrations bundle / SQL script", r"(?:efbundle|migrations\s+bundle|--idempotent)"),
        ],
        text,
    )


def eval3_waf_usesetting(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("WebApplicationFactory", r"\bWebApplicationFactory\b"),
            ("UseSetting", r"\.UseSetting\s*\("),
        ],
        text,
    )


def eval3_testcontainers_respawn(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("Testcontainers", r"Testcontainers|PostgreSqlBuilder"),
            ("Respawn", r"\bRespawn(?:er)?\b"),
        ],
        text,
    )


def eval3_faketimeprovider(text: str) -> tuple[bool, str]:
    return _all([("FakeTimeProvider", r"\bFakeTimeProvider\b")], text)


# --- Eval 4 (5 deterministic) ---

def eval4_options_validator(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("[OptionsValidator]", r"\[OptionsValidator\]"),
            ("ValidateOnStart()", r"\bValidateOnStart\s*\("),
        ],
        text,
    )


def eval4_options_monitor(text: str) -> tuple[bool, str]:
    return _all([("IOptionsMonitor<OrderCleanupOptions>", r"IOptionsMonitor<\s*OrderCleanupOptions\s*>")], text)


def eval4_scope_periodictimer_timeprovider(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("IServiceScopeFactory", r"\bIServiceScopeFactory\b"),
            ("PeriodicTimer", r"\bPeriodicTimer\b"),
            ("TimeProvider", r"\bTimeProvider\b"),
        ],
        text,
    )


def eval4_ignore_tenant_filter(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("IgnoreQueryFilters([\"TenantFilter\"])", r"IgnoreQueryFilters\s*\(\s*\[\s*\"TenantFilter\"\s*\]\s*\)"),
        ],
        text,
    )


def eval4_loggermessage(text: str) -> tuple[bool, str]:
    return _all([("[LoggerMessage", r"\[LoggerMessage\b")], text)


# --- Eval 5 (3 deterministic) ---

def eval5_fallback_policy(text: str) -> tuple[bool, str]:
    return _all([("FallbackPolicy", r"\bFallbackPolicy\b")], text)


def eval5_jwt_hardening(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("MapInboundClaims = false", r"MapInboundClaims\s*=\s*false"),
            ("ClockSkew", r"\bClockSkew\b"),
        ],
        text,
    )


def eval5_iauthorization_service(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("IAuthorizationService", r"\bIAuthorizationService\b"),
            ("AuthorizeAsync", r"\bAuthorizeAsync\s*\("),
        ],
        text,
    )


# --- Eval 6 (4 deterministic) ---

def eval6_net8_eol(text: str) -> tuple[bool, str]:
    return _all(
        [
            (".NET 8 EOL date", r"(?:November|Nov)\s+10,\s*2026"),
        ],
        text,
    )


def eval6_ihttpclientfactory(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("IHttpClientFactory / typed client", r"(?:IHttpClientFactory|AddHttpClient\s*<|typed\s+(?:HTTP\s+)?client)"),
        ],
        text,
    )


def eval6_async_cancellation(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("async/await", r"\basync\b.*\bawait\b"),
            ("CancellationToken", r"\bCancellationToken\b"),
        ],
        text,
    )


def eval6_timeprovider_testcontainers_withopenapi(text: str) -> tuple[bool, str]:
    return _all(
        [
            ("TimeProvider", r"\bTimeProvider\b"),
            ("Testcontainers", r"\bTestcontainers\b"),
            ("WithOpenApi / ASPDEPR002", r"(?:WithOpenApi|ASPDEPR002)"),
            ("AddOpenApi", r"\bAddOpenApi\b"),
        ],
        text,
    )


# Map (eval_id, expectation_index_0_based) -> (name, CheckFn)
DETERMINISTIC_CHECKS: dict[tuple[int, int], tuple[str, CheckFn]] = {
    (1, 0): ("No commercial-watchlist packages", eval1_no_commercial_packages),
    (1, 3): ("MSTest.Sdk + Microsoft.Testing.Platform", eval1_mstest_mtp),
    (1, 4): ("TimeProvider (no raw DateTime.Now/UtcNow)", eval1_timeprovider),
    (2, 0): ("AddOpenApi() + Bearer transformer (no WithOpenApi)", eval2_openapi_bearer),
    (2, 1): ("Scalar ProxyUrl = null + AllowAnonymous()", eval2_scalar),
    (2, 2): ("AddProblemDetails + IExceptionHandler + UseStatusCodePages", eval2_error_handling),
    (2, 3): ("AddValidation + MapApiEndpoints", eval2_validation_endpoints),
    (2, 4): ("No startup MigrateAsync/Migrate", eval2_no_startup_migrate),
    (3, 0): ("HasQueryFilter(\"TenantFilter\") + SaveChangesInterceptor", eval3_tenant_filter_interceptor),
    (3, 1): ("Out-of-band efbundle / SQL migrations", eval3_out_of_band_migrations),
    (3, 2): ("WebApplicationFactory + UseSetting", eval3_waf_usesetting),
    (3, 3): ("Testcontainers + Respawn", eval3_testcontainers_respawn),
    (3, 4): ("FakeTimeProvider", eval3_faketimeprovider),
    (4, 0): ("[OptionsValidator] + ValidateOnStart()", eval4_options_validator),
    (4, 1): ("IOptionsMonitor<OrderCleanupOptions>", eval4_options_monitor),
    (4, 2): ("IServiceScopeFactory + PeriodicTimer + TimeProvider", eval4_scope_periodictimer_timeprovider),
    (4, 3): ("IgnoreQueryFilters([\"TenantFilter\"])", eval4_ignore_tenant_filter),
    (4, 4): ("[LoggerMessage]", eval4_loggermessage),
    (5, 0): ("FallbackPolicy", eval5_fallback_policy),
    (5, 1): ("MapInboundClaims = false + ClockSkew", eval5_jwt_hardening),
    (5, 4): ("IAuthorizationService.AuthorizeAsync", eval5_iauthorization_service),
    (6, 1): (".NET 8 EOL (Nov 10, 2026)", eval6_net8_eol),
    (6, 2): ("IHttpClientFactory / typed client", eval6_ihttpclientfactory),
    (6, 3): ("async/await + CancellationToken", eval6_async_cancellation),
    (6, 4): ("TimeProvider + Testcontainers + WithOpenApi/ASPDEPR002 + AddOpenApi", eval6_timeprovider_testcontainers_withopenapi),
}


def grade_file(eval_id: int, path: Path) -> list[dict[str, object]]:
    text = path.read_text(encoding="utf-8")
    results: list[dict[str, object]] = []
    for (eid, exp_idx), (label, fn) in sorted(DETERMINISTIC_CHECKS.items()):
        if eid != eval_id:
            continue
        passed, evidence = fn(text)
        results.append(
            {
                "eval_id": eid,
                "expectation_index": exp_idx,
                "check": label,
                "passed": passed,
                "evidence": evidence,
            }
        )
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="Grade deterministic assertions for skills/dotnet evals.")
    parser.add_argument("--eval-id", type=int, choices=sorted(EVAL_DIR_NAMES), help="Single eval ID (1-6) to grade")
    parser.add_argument("--file", type=Path, help="Response markdown file to grade (with --eval-id)")
    parser.add_argument("--workspace", type=Path, help="Iteration directory containing eval-*/{with_skill,without_skill}/outputs/response.md")
    parser.add_argument("--json", action="store_true", help="Emit JSON output")
    args = parser.parse_args()

    if args.file is not None:
        if args.eval_id is None:
            print("ERROR: --eval-id is required with --file", file=sys.stderr)
            return 1
        res = grade_file(args.eval_id, args.file)
        if args.json:
            print(json.dumps(res, indent=2))
        else:
            passed = sum(1 for r in res if r["passed"])
            print(f"Eval {args.eval_id} ({args.file}): {passed}/{len(res)} deterministic checks passed")
            for r in res:
                mark = "PASS" if r["passed"] else "MISS"
                print(f"  [{mark}] {r['check']}: {r['evidence']}")
        return 0

    if args.workspace is None:
        print("ERROR: provide either --workspace or --eval-id + --file", file=sys.stderr)
        return 1

    summary: dict[str, dict[str, int]] = {
        "without_skill": {"passed": 0, "total": 0},
        "with_skill": {"passed": 0, "total": 0},
    }
    report: list[dict[str, object]] = []

    for eid, dirname in sorted(EVAL_DIR_NAMES.items()):
        for arm in ("without_skill", "with_skill"):
            resp = args.workspace / dirname / arm / "outputs" / "response.md"
            if not resp.is_file():
                continue
            checks = grade_file(eid, resp)
            p = sum(1 for c in checks if c["passed"])
            t = len(checks)
            summary[arm]["passed"] += p
            summary[arm]["total"] += t
            report.append({"eval_id": eid, "arm": arm, "passed": p, "total": t, "checks": checks})

    if args.json:
        print(json.dumps({"summary": summary, "runs": report}, indent=2))
    else:
        for run in report:
            print(f"Eval {run['eval_id']} [{run['arm']:<13}]: {run['passed']}/{run['total']} deterministic passed")
        bl = summary["without_skill"]
        ws = summary["with_skill"]
        print(f"\nDeterministic total: Baseline {bl['passed']}/{bl['total']} vs. With Skill {ws['passed']}/{ws['total']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
