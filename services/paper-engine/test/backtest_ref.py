"""Run POOL/backtest_strategy.py on one slice and print its metrics as JSON.

The parity test calls this so the comparison is against Jakub's real file, not
a JavaScript copy of it. The POOL folder is read-only.

Usage:
    python services/paper-engine/test/backtest_ref.py <data-dir> <start> <count> <fee-apr>
"""

import json
import sys
from pathlib import Path


def main():
    data_dir = Path(sys.argv[1]).resolve()
    start = int(sys.argv[2])
    count = int(sys.argv[3])
    fee_apr = float(sys.argv[4])

    sys.path.insert(0, str(data_dir.parent))
    import backtest_strategy as bt

    fart = bt.load(str(data_dir / "FARTCOINUSDT.1h.jsonl"))
    sol = bt.load(str(data_dir / "SOLUSDT.1h.jsonl"))
    hours = sorted(set(fart) & set(sol))
    window = hours[start:start + count]
    params = dict(bt.P)
    params["fee_apr"] = fee_apr
    result = bt.run(fart, sol, window, params)
    print(json.dumps({
        "pnl": result["pnl"],
        "injected": result["injected"],
        "fees": result["fees"],
        "costs": result["costs"],
        "recenters": result["recenters"],
        "in_frac": result["in_frac"],
        "above_frac": result["above_frac"],
        "episodes": result["episodes"],
        "days": result["days"],
    }))


if __name__ == "__main__":
    main()
