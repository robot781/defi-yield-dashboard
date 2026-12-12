"""Offline tests for the pool snapshot collector.

Run: python -m unittest scripts/test_collect_pool_snapshots.py
No network: the fixture is a saved Orca response from 2026-12-12.
"""

import contextlib
import io
import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import collect_pool_snapshots as collector  # noqa: E402


class ParseTests(unittest.TestCase):
    def setUp(self):
        self.payload = json.loads((HERE / "fixtures" / "orca-pool.json").read_text(encoding="utf-8"))

    def test_parses_the_saved_orca_response(self):
        row = collector.parse_pool(self.payload, observed_at="2026-12-12T05:00:00Z")
        self.assertEqual(row["address"], collector.POOL)
        self.assertEqual(row["slot"], 480465743)
        self.assertEqual(row["tick"], 219)
        self.assertAlmostEqual(row["tvl_usdc"], 406523.32, places=2)
        self.assertEqual(row["fee_rate"], 1600)
        self.assertEqual(row["protocol_fee_rate"], 1300)
        self.assertEqual(row["observed_at"], "2026-12-12T05:00:00Z")
        self.assertGreater(row["liquidity"], "0")
        self.assertIsNotNone(row["fee_growth_global_a"])
        self.assertGreater(row["volume_24h_usdc"], 0)

    def test_rejects_a_payload_without_pool_data(self):
        with self.assertRaises(ValueError):
            collector.parse_pool({"data": {"address": "x"}})
        with self.assertRaises(ValueError):
            collector.parse_pool({"nope": True})
        with self.assertRaises(ValueError):
            collector.parse_pool("not a dict")


class DatabaseTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = Path(self.tmp.name) / "snapshots.db"
        self.conn = collector.open_db(self.db)
        self.payload = json.loads((HERE / "fixtures" / "orca-pool.json").read_text(encoding="utf-8"))

    def tearDown(self):
        self.conn.close()
        self.tmp.cleanup()

    def test_first_insert_wins_and_duplicate_slots_are_ignored(self):
        row = collector.parse_pool(self.payload, observed_at="2026-12-12T05:00:00Z")
        self.assertEqual(collector.insert_row(self.conn, row), 1)
        row2 = dict(row)
        row2["observed_at"] = "2026-12-12T05:10:00Z"
        self.assertEqual(collector.insert_row(self.conn, row2), 0)
        count = self.conn.execute("SELECT COUNT(*) FROM pool_snapshots").fetchone()[0]
        self.assertEqual(count, 1)
        observed = self.conn.execute("SELECT observed_at FROM pool_snapshots").fetchone()[0]
        self.assertEqual(observed, "2026-12-12T05:00:00Z")

    def test_schema_keeps_cumulative_fee_growth_exact(self):
        row = collector.parse_pool(self.payload)
        collector.insert_row(self.conn, row)
        stored = self.conn.execute(
            "SELECT fee_growth_global_a, fee_growth_global_b, liquidity FROM pool_snapshots"
        ).fetchone()
        self.assertEqual(stored[0], row["fee_growth_global_a"])
        self.assertEqual(stored[1], row["fee_growth_global_b"])
        self.assertEqual(stored[2], row["liquidity"])


class CommandTests(unittest.TestCase):
    def test_once_with_fixture_writes_one_row(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "one.db"
            with contextlib.redirect_stdout(io.StringIO()):
                code = collector.main(["--once", "--fixture", str(HERE / "fixtures" / "orca-pool.json"), "--db", str(db)])
            self.assertEqual(code, 0)
            conn = sqlite3.connect(str(db))
            try:
                self.assertEqual(conn.execute("SELECT COUNT(*) FROM pool_snapshots").fetchone()[0], 1)
            finally:
                conn.close()


if __name__ == "__main__":
    unittest.main()
