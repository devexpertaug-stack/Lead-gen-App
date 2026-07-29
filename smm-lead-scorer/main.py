#!/usr/bin/env python3
"""CLI for the SMM lead scorer.

Examples:
  python main.py --input sample_input.csv --output leads_scored.csv
  python main.py -i maps.csv -o out.csv --provider graph --min-score 6
  python main.py -i maps.csv -o out.csv --no-cache
"""
from __future__ import annotations

import argparse
import sys
from dataclasses import replace

from config import SETTINGS
import pipeline


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Score & segment SMM/web-design leads from a Google Maps CSV.")
    p.add_argument("-i", "--input", required=True, help="Input CSV from your scraper")
    p.add_argument("-o", "--output", default="leads_scored.csv", help="Output CSV path")
    p.add_argument("--provider", choices=["apify", "graph"], help="Instagram backend (overrides IG_PROVIDER)")
    p.add_argument("--min-score", type=int, default=0, help="Only export leads with score >= this")
    p.add_argument("--no-cache", action="store_true", help="Ignore/skip the local IG cache")
    return p


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)
    settings = SETTINGS
    if args.provider:
        settings = replace(settings, provider=args.provider)

    try:
        leads = pipeline.run(
            input_path=args.input,
            output_path=args.output,
            settings=settings,
            min_score=args.min_score,
            use_cache=not args.no_cache,
        )
    except FileNotFoundError:
        print(f"Input file not found: {args.input}", file=sys.stderr)
        return 2
    except RuntimeError as e:
        print(f"Config/setup error: {e}", file=sys.stderr)
        return 3

    print(pipeline.summarize(leads))
    print(f"Wrote {len(leads)} rows -> {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
