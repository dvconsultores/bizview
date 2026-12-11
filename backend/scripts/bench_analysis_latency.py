"""Feature 077 SC-004 benchmark: nearest-rank p95 of POST /api/analytics/analyze.

The benchmark needs a running installation, a bearer token, a report with data and a configured
AI provider. `--dry-run` validates the plan without any network call; a live run writes the raw
durations and the p95 so the result can be recorded without inventing it.

Usage:
    python scripts/bench_analysis_latency.py --dry-run --report-id ventas \
        --selection '{"period":"custom","from":"2026-09-27","to":"2026-09-28", ...}'
    python scripts/bench_analysis_latency.py --base-url http://host:8081 --token "$TOKEN" \
        --report-id ventas --selection '...' --n 40 --out sc004.json
"""
import argparse
import json
import math
import sys
import time
import urllib.request

MIN_SAMPLES = 40
LIMIT_MS = 10_000


def nearest_rank_p95(samples: list[float]) -> float:
    """Nearest-rank 95th percentile: the smallest value whose rank reaches ceil(0.95 * n)."""
    if not samples:
        raise ValueError("no samples")
    ordered = sorted(samples)
    rank = math.ceil(0.95 * len(ordered))
    return ordered[max(rank - 1, 0)]


def _post(url: str, payload: dict, token: str) -> dict:
    body = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        url, data=body, method="POST",
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.loads(response.read().decode("utf-8"))


def _get(url: str, token: str) -> dict:
    request = urllib.request.Request(url, headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.loads(response.read().decode("utf-8"))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="SC-004 latency benchmark for feature 077")
    parser.add_argument("--base-url", default="http://127.0.0.1:8081")
    parser.add_argument("--token", default="", help="bearer token; never printed")
    parser.add_argument("--report-id", required=True)
    parser.add_argument("--selection", required=True, help="JSON selection object")
    parser.add_argument("--locale", default="es")
    parser.add_argument("--n", type=int, default=MIN_SAMPLES)
    parser.add_argument("--out", default="", help="write the raw result JSON here")
    parser.add_argument("--dry-run", action="store_true",
                        help="validate arguments and print the plan; no network call")
    args = parser.parse_args(argv)
    if args.n < MIN_SAMPLES:
        parser.error(f"--n must be >= {MIN_SAMPLES} for SC-004")
    selection = json.loads(args.selection)
    plan = {"samples": args.n, "limit_ms": LIMIT_MS, "report_id": args.report_id,
            "locale": args.locale, "selection": selection}
    if args.dry_run:
        print("dry-run: no request sent")
        print(json.dumps(plan, ensure_ascii=False, indent=2))
        return 0
    if not args.token:
        parser.error("--token is required for a live run")

    data = _get(f"{args.base_url}/api/reports/{args.report_id}/data", args.token)
    version = (data.get("freshness") or {}).get("data_version")
    if not version:
        parser.error("the report payload has no data_version; cannot bind the analysis")
    durations: list[float] = []
    for _ in range(args.n):
        started = time.monotonic()
        _post(f"{args.base_url}/api/analytics/analyze",
              {"report_id": args.report_id, "selection": selection,
               "result_version": version, "result": data, "locale": args.locale},
              args.token)
        durations.append(round((time.monotonic() - started) * 1000, 1))
    p95 = nearest_rank_p95(durations)
    result = {**plan, "measured": True, "provider": "configured installation provider",
              "durations_ms": durations, "p95_ms": p95, "limit_met": p95 <= LIMIT_MS}
    if args.out:
        with open(args.out, "w", encoding="utf-8") as handle:
            json.dump(result, handle, ensure_ascii=False, indent=2)
    print(json.dumps({key: result[key] for key in ("samples", "p95_ms", "limit_ms", "limit_met")},
                     indent=2))
    return 0 if result["limit_met"] else 1


if __name__ == "__main__":
    sys.exit(main())
