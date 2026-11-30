#!/usr/bin/env python3
"""Standalone CLI runner for SolidSay Monetization E2E Test Suite (Tiers 1-4).

Usage:
  python3 tests/e2e/run_e2e.py --list
  python3 tests/e2e/run_e2e.py --tier 1
  python3 tests/e2e/run_e2e.py --tier all --filter T1-F00
  python3 tests/e2e/run_e2e.py --tier all --json-report /tmp/e2e-report.json

Exit codes:
  0 - All executed tests passed (or --list succeeded)
  1 - One or more tests failed
  2 - CLI argument error or harness setup failure
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

# Ensure sibling modules in tests/e2e/ are importable regardless of CWD
E2E_DIR = Path(__file__).resolve().parent
if str(E2E_DIR) not in sys.path:
    sys.path.insert(0, str(E2E_DIR))

from helpers import (  # noqa: E402
    BrowserSession,
    StaticRepoServer,
    TestCase,
    TestContext,
    format_failure,
    now_ms,
)
import tier1_features  # noqa: E402
import tier2_boundaries  # noqa: E402
import tier3_combinations  # noqa: E402
import tier4_scenarios  # noqa: E402

TIER_MODULES = {
    1: ("Tier 1 — Feature Coverage (Happy-Path)", tier1_features),
    2: ("Tier 2 — Boundary, Corner & Negative Cases", tier2_boundaries),
    3: ("Tier 3 — Cross-Feature Combinations", tier3_combinations),
    4: ("Tier 4 — Real-World Persona Scenarios", tier4_scenarios),
}


def parse_args(argv: List[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="run_e2e.py",
        description="SolidSay Monetization Independent E2E Test Runner (Tiers 1-4)",
    )
    parser.add_argument(
        "--tier",
        choices=["1", "2", "3", "4", "all"],
        default="all",
        help="Tier to execute (default: all)",
    )
    parser.add_argument(
        "--list",
        action="store_true",
        help="List all discovered test IDs and descriptions without executing them",
    )
    parser.add_argument(
        "--filter",
        dest="filter_str",
        default="",
        help="Run only tests whose ID, area, or description contains this substring (case-insensitive)",
    )
    parser.add_argument(
        "--json-report",
        dest="json_report",
        default="",
        help="Optional path to write a JSON test execution report",
    )
    return parser.parse_args(argv)


def collect_tests(tier_arg: str, filter_str: str) -> List[TestCase]:
    tier_nums = [1, 2, 3, 4] if tier_arg == "all" else [int(tier_arg)]
    selected: List[TestCase] = []
    needle = filter_str.strip().lower()
    for tnum in tier_nums:
        _, mod = TIER_MODULES[tnum]
        for tc in mod.get_tests():
            if needle:
                hay = f"{tc.id} {tc.area} {tc.description}".lower()
                if needle not in hay:
                    continue
            selected.append(tc)
    return selected


def print_test_list(tests: List[TestCase]) -> None:
    by_tier: Dict[int, List[TestCase]] = {}
    for tc in tests:
        by_tier.setdefault(tc.tier, []).append(tc)

    for tnum in sorted(by_tier.keys()):
        label, _ = TIER_MODULES[tnum]
        cases = by_tier[tnum]
        print(f"\n=== {label} ({len(cases)} tests) ===")
        for tc in cases:
            print(f"  {tc.id:<12} [{tc.area}] {tc.description}")

    print(f"\nTotal discovered tests: {len(tests)}")


def main(argv: List[str]) -> int:
    try:
        args = parse_args(argv)
    except SystemExit as exc:
        return int(exc.code) if isinstance(exc.code, int) else 2

    tests = collect_tests(args.tier, args.filter_str)
    if args.list:
        print_test_list(tests)
        return 0

    if not tests:
        print(f"No tests matched --tier={args.tier} --filter={args.filter_str!r}", file=sys.stderr)
        return 2

    results: List[Dict[str, Any]] = []
    tier_stats: Dict[int, Dict[str, int]] = {}
    t_start_all = now_ms()

    try:
        with StaticRepoServer() as server, BrowserSession() as browser:
            ctx = TestContext(base_url=server.base_url, browser=browser)
            print(f"SolidSay E2E Runner | server={server.base_url} | tests={len(tests)}", flush=True)

            current_tier = None
            for tc in tests:
                if tc.tier != current_tier:
                    current_tier = tc.tier
                    label, _ = TIER_MODULES[current_tier]
                    print(f"\n--- {label} ---", flush=True)
                    tier_stats.setdefault(current_tier, {"passed": 0, "failed": 0})

                t0 = now_ms()
                status = "PASS"
                reason = ""
                try:
                    tc.fn(ctx)
                except BaseException as exc:  # noqa: BLE001
                    if isinstance(exc, KeyboardInterrupt):
                        raise
                    status = "FAIL"
                    reason = format_failure(exc)
                dur_ms = round(now_ms() - t0, 1)

                if status == "PASS":
                    tier_stats[tc.tier]["passed"] += 1
                    print(f"  [PASS] {tc.id:<10} ({dur_ms:>6.1f}ms) {tc.description}", flush=True)
                else:
                    tier_stats[tc.tier]["failed"] += 1
                    print(f"  [FAIL] {tc.id:<10} ({dur_ms:>6.1f}ms) {tc.description}", flush=True)
                    print(f"         -> {reason}", flush=True)

                results.append(
                    {
                        "id": tc.id,
                        "tier": tc.tier,
                        "area": tc.area,
                        "description": tc.description,
                        "status": status,
                        "duration_ms": dur_ms,
                        "error": reason or None,
                    }
                )
    except KeyboardInterrupt:
        print("\nInterrupted by user.", file=sys.stderr)
        return 2
    except Exception as exc:  # noqa: BLE001
        print(f"Harness setup error: {format_failure(exc)}", file=sys.stderr)
        return 2

    total_ms = round(now_ms() - t_start_all, 1)
    total_passed = sum(s["passed"] for s in tier_stats.values())
    total_failed = sum(s["failed"] for s in tier_stats.values())

    print("\n================ E2E SUMMARY ================")
    for tnum in sorted(tier_stats.keys()):
        st = tier_stats[tnum]
        print(f"  Tier {tnum}: {st['passed']} passed, {st['failed']} failed")
    print(f"  TOTAL : {total_passed} passed, {total_failed} failed ({total_ms:.1f}ms)")
    print("=============================================")

    if args.json_report:
        report_path = Path(args.json_report)
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_obj = {
            "total": len(results),
            "passed": total_passed,
            "failed": total_failed,
            "duration_ms": total_ms,
            "tiers": tier_stats,
            "results": results,
        }
        report_path.write_text(json.dumps(report_obj, indent=2), encoding="utf-8")
        print(f"JSON report written to {report_path}")

    return 0 if total_failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
