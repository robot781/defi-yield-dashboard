#!/usr/bin/env python3
"""Snapshot the Orca FARTCOIN/SOL whirlpool into SQLite.

The free history sources stop at daily TVL and hourly volume. This collector
gives us the missing part going forward: pool TVL, active liquidity, current
tick, token balances and the cumulative fee-growth counters, every N minutes.
Fee growth is cumulative, so two snapshots bound the exact fees earned between
them without trusting a third party's 24h window.

One request per sample, free and keyless:
    https://api.orca.so/v2/solana/pools/<pool>

Usage:
    python scripts/collect_pool_snapshots.py --once
    python scripts/collect_pool_snapshots.py                     # every 10 min
    python scripts/collect_pool_snapshots.py --interval 300
    python scripts/collect_pool_snapshots.py --fixture scripts/fixtures/orca-pool.json --once

Default database: data/pool-snapshots.db (gitignored). This script never
schedules itself; start it in a terminal or under a process manager.
"""

import argparse
import json
import sqlite3
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

POOL = "Tuy6gMupGQN7wCZ8rVP1EuLRYB132VSo9Smy4AJvQgn"
API = "https://api.orca.so/v2/solana/pools/" + POOL
USER_AGENT = "yield-desk-collector/1.0"
ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "data" / "pool-snapshots.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS pool_snapshots (
    slot                INTEGER PRIMARY KEY,
    observed_at         TEXT NOT NULL,
    pool_updated_at     TEXT,
    address             TEXT NOT NULL,
    price               REAL,
    tvl_usdc            REAL,
    liquidity           TEXT,
    tick                INTEGER,
    sqrt_price          TEXT,
    fee_rate            INTEGER,
    protocol_fee_rate   INTEGER,
    token_balance_a     TEXT,
    token_balance_b     TEXT,
    fee_growth_global_a TEXT,
    fee_growth_global_b TEXT,
    volume_24h_usdc     REAL,
    fees_24h_usdc       REAL,
    yield_24h           REAL,
    volume_delta_24h    REAL,
    tvl_delta_24h       REAL
);
CREATE INDEX IF NOT EXISTS idx_pool_snapshots_observed ON pool_snapshots (observed_at);
"""

def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _number(value, name):
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        raise ValueError("field %s is not numeric: %r" % (name, value))


def parse_pool(payload, observed_at=None):
    """Turn one Orca pool response into a flat row. Pure, no network, no DB."""
    if not isinstance(payload, dict):
        raise ValueError("payload is not an object")
    data = payload.get("data")
    if not isinstance(data, dict):
        raise ValueError("payload has no data object")
    if not data.get("address") or not data.get("updatedSlot"):
        raise ValueError("payload has no address or updatedSlot")
    stats = data.get("stats") or {}
    day = stats.get("24h") or {}
    row = {
        "slot": int(data["updatedSlot"]),
        "observed_at": observed_at or utc_now(),
        "pool_updated_at": data.get("updatedAt"),
        "address": data["address"],
        "price": _number(data.get("price"), "price"),
        "tvl_usdc": _number(data.get("tvlUsdc"), "tvlUsdc"),
        "liquidity": data.get("liquidity"),
        "tick": int(data["tickCurrentIndex"]) if data.get("tickCurrentIndex") is not None else None,
        "sqrt_price": data.get("sqrtPrice"),
        "fee_rate": int(data["feeRate"]) if data.get("feeRate") is not None else None,
        "protocol_fee_rate": int(data["protocolFeeRate"]) if data.get("protocolFeeRate") is not None else None,
        "token_balance_a": data.get("tokenBalanceA"),
        "token_balance_b": data.get("tokenBalanceB"),
        "fee_growth_global_a": data.get("feeGrowthGlobalA"),
        "fee_growth_global_b": data.get("feeGrowthGlobalB"),
        "volume_24h_usdc": _number(day.get("volume"), "stats.24h.volume"),
        "fees_24h_usdc": _number(day.get("fees"), "stats.24h.fees"),
        "yield_24h": _number(day.get("yieldOverTvl"), "stats.24h.yieldOverTvl"),
        "volume_delta_24h": _number(day.get("volumeDelta"), "stats.24h.volumeDelta"),
        "tvl_delta_24h": _number(day.get("tvlDelta"), "stats.24h.tvlDelta"),
    }
    if row["tvl_usdc"] is None or row["tvl_usdc"] <= 0:
        raise ValueError("payload has no usable tvlUsdc")
    return row


def open_db(path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path))
    conn.executescript(SCHEMA)
    return conn


def insert_row(conn, row):
    cols = [
        "slot", "observed_at", "pool_updated_at", "address", "price", "tvl_usdc",
        "liquidity", "tick", "sqrt_price", "fee_rate", "protocol_fee_rate",
        "token_balance_a", "token_balance_b", "fee_growth_global_a",
        "fee_growth_global_b", "volume_24h_usdc", "fees_24h_usdc", "yield_24h",
        "volume_delta_24h", "tvl_delta_24h",
    ]
    placeholders = ",".join("?" for _ in cols)
    sql = "INSERT OR IGNORE INTO pool_snapshots (" + ",".join(cols) + ") VALUES (" + placeholders + ")"
    cur = conn.execute(sql, [row.get(c) for c in cols])
    conn.commit()
    return cur.rowcount


def fetch_pool(url=API, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        body = res.read()
    return json.loads(body.decode("utf-8"))


def print_row(row, inserted):
    apr = row["yield_24h"] * 365 if row["yield_24h"] is not None else None
    print(
        "%s slot=%s tvl=$%s liquidity=%s tick=%s 24h fee yield=%s"
        % (
            row["observed_at"],
            row["slot"],
            format(row["tvl_usdc"], ",.0f") if row["tvl_usdc"] is not None else "n/a",
            row["liquidity"],
            row["tick"],
            (format(apr * 100, ".2f") + "% APR") if apr is not None else "n/a",
        )
        + ("" if inserted else " (duplicate slot, kept the first)")
    )


def main(argv=None):
    parser = argparse.ArgumentParser(description="Snapshot the Orca FARTCOIN/SOL pool into SQLite.")
    parser.add_argument("--db", default=str(DEFAULT_DB), help="SQLite file (default: data/pool-snapshots.db)")
    parser.add_argument("--once", action="store_true", help="take one sample and exit")
    parser.add_argument("--interval", type=int, default=600, help="seconds between samples (default 600)")
    parser.add_argument("--max-runs", type=int, default=0, help="stop after N samples, 0 means forever")
    parser.add_argument("--fixture", help="read a saved Orca response instead of the network")
    args = parser.parse_args(argv)

    conn = open_db(args.db)
    runs = 0
    while True:
        try:
            if args.fixture:
                payload = json.loads(Path(args.fixture).read_text(encoding="utf-8"))
            else:
                payload = fetch_pool()
            row = parse_pool(payload)
            inserted = insert_row(conn, row) > 0
            print_row(row, inserted)
        except (ValueError, OSError, urllib.error.URLError, json.JSONDecodeError) as exc:
            print("sample failed at %s: %s" % (utc_now(), exc), file=sys.stderr)
        runs += 1
        if args.once or (args.max_runs and runs >= args.max_runs):
            break
        time.sleep(max(10, args.interval))
    conn.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
