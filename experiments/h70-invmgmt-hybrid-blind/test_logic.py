"""Offline synthetic tests for H70. No gym reset, rollout, secrets, or LLM I/O."""

from __future__ import annotations

import copy
import json
import math
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import hybrid_h70 as h  # noqa: E402


def flat_demand(value: float) -> list[float]:
    return [float(value)] * 30


def event_series(t_event: int, peak: float = 80.0) -> list[float]:
    """A synthetic trend/seasonal-free jump against six flat values of 20."""
    demand = flat_demand(20.0)
    demand[t_event] = peak
    return demand


def valid_answer(value: float = 10.0) -> str:
    return json.dumps({"orders": [[value] * 11 for _ in range(5)]})


def valid_entry(seed: int, profit: float = 110.0, bstar: float = 100.0):
    return {
        str(seed): {
            "seed": seed,
            "Bstar": bstar,
            "profit": profit,
            "q1": True,
            "fallback": False,
            "event_alarms": [],
            "first_event_alarm": None,
            "trigger": 15,
            "trigger_kind": "scheduled",
            "wake_start": 16,
        }
    }


class TriggerTests(unittest.TestCase):
    def test_ols_one_step_extrapolation(self):
        self.assertAlmostEqual(h.ols_pred([2.0, 4.0, 6.0]), 8.0)
        self.assertAlmostEqual(h.ols_pred([3.0, 3.0]), 3.0)

    def test_flat_future_never_false_alarms(self):
        self.assertEqual(h.derive_trigger(flat_demand(20.0))["event_alarms"], [])
        self.assertEqual(h.derive_trigger(flat_demand(45.0))["event_alarms"], [])

    def test_no_event_schedules_watchdog_at_15(self):
        d = flat_demand(20.0)
        out = h.derive_trigger(d)
        self.assertEqual(out["first_event_alarm"], None)
        self.assertEqual(out["trigger"], 15)
        self.assertEqual(out["trigger_kind"], "scheduled")
        self.assertEqual(out["wake_start"], 16)

    def test_early_event_triggers_its_own_period_and_never_second(self):
        for t in (8, 9, 14):
            out = h.derive_trigger(event_series(t))
            self.assertEqual(out["first_event_alarm"], t)
            self.assertEqual(out["trigger"], t)
            self.assertEqual(out["trigger_kind"], "event")
            self.assertEqual(out["wake_start"], t + 1)
            self.assertIn(t, out["event_alarms"])

    def test_simultaneous_event_at_15_is_event(self):
        out = h.derive_trigger(event_series(15))
        self.assertEqual(out["first_event_alarm"], 15)
        self.assertEqual(out["trigger"], 15)
        self.assertEqual(out["trigger_kind"], "event")
        self.assertEqual(out["wake_start"], 16)

    def test_event_after_watchdog_is_recorded_but_scheduled(self):
        out = h.derive_trigger(event_series(20))
        self.assertEqual(out["first_event_alarm"], 20)
        self.assertIn(20, out["event_alarms"])
        self.assertEqual(out["trigger"], 15)
        self.assertEqual(out["trigger_kind"], "scheduled")
        self.assertEqual(out["wake_start"], 16)

    def test_event_alarm_requires_both_filters(self):
        # D>=45 alone (z below 2) is not enough.
        d = flat_demand(20.0)
        d[10] = 44.0
        self.assertNotIn(10, h.derive_trigger(d)["event_alarms"])
        # Inclusive demand floor: 45 with a large z alarms; 44.999 does not.
        d = flat_demand(20.0)
        d[10] = 45.0
        self.assertIn(10, h.derive_trigger(d)["event_alarms"])
        d[10] = 44.999
        self.assertNotIn(10, h.derive_trigger(d)["event_alarms"])
        # z>=2 alone, D below 45, is not enough.
        d = flat_demand(20.0)
        d[10] = 44.0
        scan = h.event_scan(d)
        row10 = next(row for row in scan if row["t"] == 10)
        self.assertGreater(row10["z"], 2.0)
        self.assertFalse(row10["alarm"])

    def test_z_threshold_boundary_and_no_ratio_filter(self):
        # A flat series of 45 has D>=45 but zero residual, hence sigma floor 3.
        # F_t=45 => D_t=51 gives z=2.0 exactly and must alarm (inclusive >=).
        flat45 = flat_demand(45.0)
        flat45[12] = 51.0
        row = next(x for x in h.event_scan(flat45) if x["t"] == 12)
        # sigma uses residuals from the prior six points, all zero => 3.0.
        self.assertAlmostEqual(row["z"], 2.0)
        self.assertTrue(row["alarm"])
        self.assertGreaterEqual(51.0 / 45.0, 1.0)  # no 1.4x ratio filter
        self.assertLess(51.0 / 45.0, 1.4)
        # Just below boundary must not alarm.
        flat_below = flat_demand(45.0)
        flat_below[12] = 50.999
        row_below = next(x for x in h.event_scan(flat_below) if x["t"] == 12)
        self.assertLess(row_below["z"], 2.0)
        self.assertFalse(row_below["alarm"])

    def test_sigma_floor_and_warmup(self):
        scan = h.event_scan(flat_demand(20.0))
        self.assertEqual([x["t"] for x in scan], list(range(8, 30)))
        self.assertTrue(all(math.isclose(x["sigma"], 3.0) for x in scan))

    def test_sigma_uses_four_expanding_residuals_over_m_minus_one(self):
        # Prior six points [0,0,0,0,0,6]: OLS extrapolates to F_8=4.
        # Expanding residuals at i=2..5 are [0,0,0,6], so
        # sigma=sqrt(36/(4-1))=sqrt(12), not the 3.0 floor.
        d = [0.0] * 30
        d[2:8] = [0.0, 0.0, 0.0, 0.0, 0.0, 6.0]
        d[8] = 8.0
        row = next(x for x in h.event_scan(d) if x["t"] == 8)
        self.assertAlmostEqual(row["pred"], 4.0)
        self.assertAlmostEqual(row["sigma"], math.sqrt(12.0))
        self.assertAlmostEqual(row["z"], 4.0 / math.sqrt(12.0))
        self.assertFalse(row["alarm"])

    def test_nonfinite_or_wrong_length_demand_rejected(self):
        with self.assertRaises(ValueError):
            h.event_scan([20.0] * 29)
        bad = flat_demand(20.0)
        bad[3] = float("nan")
        with self.assertRaises(ValueError):
            h.event_scan(bad)


class AnswerTests(unittest.TestCase):
    def test_valid_strict_answer(self):
        orders, note = h.parse_orders(" \n" + valid_answer() + "\n")
        self.assertEqual(note, "ok")
        self.assertEqual(len(orders), 5)
        self.assertTrue(all(len(row) == 11 for row in orders))
        self.assertEqual(h.bounds_summary(orders)["out_of_bounds"], 0)

    def test_inclusive_bounds_and_out_of_bounds_counts(self):
        orders, _ = h.parse_orders(
            json.dumps({"orders": [[0] * 11 for _ in range(4)] + [[3100] * 11]})
        )
        self.assertEqual(h.bounds_summary(orders)["out_of_bounds"], 0)
        bad = copy.deepcopy(orders)
        bad[0][0] = -0.001
        bad[4][10] = 3100.001
        self.assertEqual(h.bounds_summary(bad)["out_of_bounds"], 2)

    def test_wrong_shape_rejected(self):
        for rows in (4, 6):
            txt = json.dumps({"orders": [[1] * 11 for _ in range(rows)]})
            self.assertIsNone(h.parse_orders(txt)[0])
        for cols in (10, 12):
            txt = json.dumps({"orders": [[1] * cols for _ in range(5)]})
            self.assertIsNone(h.parse_orders(txt)[0])

    def test_nonfinite_bool_string_and_huge_numbers_rejected(self):
        for token in ("NaN", "Infinity", "-Infinity", "true", '"1"', "1e999"):
            rows = [[token] * 11] + [["1"] * 11 for _ in range(4)]
            txt = (
                '{"orders": ['
                + ",".join("[" + ",".join(row) + "]" for row in rows)
                + "]}"
            )
            self.assertIsNone(h.parse_orders(txt)[0], token)

    def test_only_orders_and_no_embedded_repair(self):
        self.assertIsNone(
            h.parse_orders(json.dumps({"orders": [[1] * 11] * 5, "x": 1}))[0]
        )
        self.assertIsNone(
            h.parse_orders('here is JSON: {"orders": [[1]]}')[0]
        )
        self.assertIsNone(
            h.parse_orders(
                '{"orders": ' + json.dumps([[1] * 11 for _ in range(5)]) + ","
                '"x": 1}'
            )[0]
        )
        duplicate = (
            '{"orders": '
            + json.dumps([[1] * 11 for _ in range(5)])
            + ', "orders": '
            + json.dumps([[1] * 11 for _ in range(5)])
            + "}"
        )
        self.assertIsNone(h.parse_orders(duplicate)[0])


class ScoringTests(unittest.TestCase):
    def make_entries(self, profits, kinds=None):
        entries = {}
        for i, seed in enumerate(h.SEEDS):
            profit = profits[i]
            entries.update(valid_entry(seed, profit=profit if profit is not None else 0))
            if profit is None:
                entries[str(seed)].update(profit=None, q1=False, fallback=None)
            if kinds:
                entries[str(seed)]["trigger_kind"] = kinds[i]
                entries[str(seed)]["first_event_alarm"] = (
                    14 if kinds[i] == "event" else None
                )
        return entries

    def test_q2_four_beats_and_mean_exactly_one_percent_passes(self):
        # Four strict beats at +1.5%; [1.5,1.5,1.5,1.5,0,0] => mean +1.0%.
        entries = self.make_entries([101.5, 101.5, 101.5, 101.5, 100, 100])
        result = h.summarize_h70(entries)
        self.assertTrue(result["Q1_pass"])
        self.assertEqual(result["n_beat"], 4)
        self.assertEqual(result["mean_gain_pct"], 1.0)
        self.assertTrue(result["Q2_pass"])

    def test_q2_below_one_percent_fails(self):
        entries = self.make_entries([101.01, 101.01, 101.01, 101.01, 100, 100])
        # mean = 4*1.01/6 = 0.6733%, below +1%.
        result = h.summarize_h70(entries)
        self.assertEqual(result["n_beat"], 4)
        self.assertFalse(result["Q2_pass"])
        # Just below +1.0% must fail even though 3-decimal display rounds to 1.0.
        entries = self.make_entries(
            [101.4999, 101.4999, 101.4999, 101.4999, 100, 100]
        )
        result = h.summarize_h70(entries)
        self.assertEqual(result["n_beat"], 4)
        self.assertEqual(result["mean_gain_pct"], 1.0)
        self.assertFalse(result["Q2_pass"])

    def test_q2_three_beats_fails_even_with_large_gain(self):
        entries = self.make_entries([200, 200, 200, 100, 100, 100])
        result = h.summarize_h70(entries)
        self.assertEqual(result["n_beat"], 3)
        self.assertGreater(result["mean_gain_pct"], 1.0)
        self.assertFalse(result["Q2_pass"])

    def test_q2_tie_does_not_count_as_beat(self):
        entries = self.make_entries([102, 102, 102, 102, 102, 100])
        # Five beats at +2%, one tie; still passes. Now three beats + three ties:
        result = h.summarize_h70(entries)
        self.assertTrue(result["Q2_pass"])
        entries = self.make_entries([102, 102, 102, 100, 100, 100])
        self.assertFalse(h.summarize_h70(entries)["Q2_pass"])

    def test_missing_answer_cannot_be_renormalized_to_five(self):
        entries = self.make_entries([150, 150, 150, 150, 100, None])
        result = h.summarize_h70(entries)
        self.assertEqual(result["n_valid"], 5)
        self.assertFalse(result["Q1_pass"])
        self.assertFalse(result["Q2_pass"])

    def test_q3_reports_event_and_scheduled_without_purity_pass(self):
        entries = self.make_entries(
            [101] * 6,
            kinds=["event", "event", "scheduled", "scheduled", "scheduled", "scheduled"],
        )
        result = h.summarize_h70(entries)
        audit = result["Q3_audit"]
        self.assertEqual(audit["trigger_kind_counts"], {"event": 2, "scheduled": 4})
        self.assertTrue(audit["has_early_event_t_lt_15"])
        self.assertEqual(audit["early_event_seed_t_lt_15"], [8301, 8302])
        self.assertNotIn("Q3_pass", result)
        self.assertIn("not anomaly-only", audit["note"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
