#!/usr/bin/env python3
"""H71 offline synthetic unit tests.

No gym_invmgmt import, no CoreEnv.reset, no rollout, no reader/LLM, no blind
main(). All demand series, answers and profits below are synthetic.
"""

import ast
import copy
import importlib
import importlib.util
import json
import math
import os
import sys
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import h71_arms as h  # noqa: E402

H70_DIR = HERE.parent / "h70-invmgmt-hybrid-blind"
S = h.SEEDS
B = 100.0


def flat(value=20.0):
    return [float(value)] * 30


def with_spikes(spikes, base=20.0):
    d = flat(base)
    for t, v in spikes.items():
        d[t] = float(v)
    return d


def orders_fixture():
    return [[float((r * 10) + c) for c in range(11)] for r in range(5)]


def answer_text(rows=None):
    return json.dumps({"orders": orders_fixture() if rows is None else rows})


def raw_answer(cell_token, i=0, j=0):
    parts = []
    for r in range(5):
        cells = [cell_token if (r == i and c == j) else "0.0" for c in range(11)]
        parts.append("[" + ", ".join(cells) + "]")
    return '{"orders": [' + ", ".join(parts) + "]}"


def entry(seed, profit, bstar=B, valid=True, n_llm=5, n_base=25, fallback=False, **kw):
    out = {
        "seed": seed, "Bstar": bstar, "profit": profit, "valid": valid,
        "fallback": fallback, "n_llm_steps": n_llm, "n_baseline_steps": n_base,
    }
    out.update(kw)
    return out


def entries_with(profits, bstar=B, **kw):
    out = {}
    for seed, p in zip(S, profits):
        if p is None:
            out[str(seed)] = dict(seed=seed, Bstar=bstar, profit=None, valid=False, fallback=False, n_llm_steps=0, n_baseline_steps=0)
        else:
            out[str(seed)] = entry(seed, p, bstar, **kw)
    return out


def make_seed_results(fa_by_seed, profits=None, bstars=None):
    profits = profits or {}
    bstars = bstars or {}
    sr = {}
    for seed in S:
        b = float(bstars.get(seed, 1000.0))
        fa = fa_by_seed.get(seed)
        arms = {}
        for arm in h.ARMS:
            p = profits.get(seed, {}).get(arm, b)
            arms[arm] = entry(seed, p, b)
        sr[str(seed)] = {
            "seed": seed, "Bstar": b, "first_actionable": fa,
            "early_event": bool(fa is not None and fa < 15), "arms": arms,
        }
    return sr


def synthetic_scan(alarms):
    return [{"t": t, "alarm": t in set(alarms)} for t in range(h.EVENT_T_MIN, h.EVENT_T_MAX + 1)]


class ParityWithH70(unittest.TestCase):
    @staticmethod
    def _assigns(path, names):
        tree = ast.parse(Path(path).read_text(encoding="utf-8-sig"))
        out = {}
        for node in tree.body:
            if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
                if node.targets[0].id in names:
                    out[node.targets[0].id] = node.value
        return out

    def test_static_kw_default_are_identical_to_h70(self):
        names = {"KW", "DEFAULT", "STATIC"}
        old_run = self._assigns(H70_DIR / "blind_run.py", names)
        old_fin = self._assigns(H70_DIR / "blind_finalize.py", {"KW", "DEFAULT"})
        new_run = self._assigns(HERE / "blind_run.py", names)
        new_fin = self._assigns(HERE / "blind_finalize.py", {"KW", "DEFAULT"})
        self.assertEqual(set(old_run), names)
        for name in names:
            self.assertEqual(ast.dump(old_run[name]), ast.dump(new_run[name]), name)
        for name in ("KW", "DEFAULT"):
            self.assertEqual(ast.dump(old_fin[name]), ast.dump(new_fin[name]), name)

    def test_event_scan_parity_with_h70_on_synthetic_series(self):
        spec = importlib.util.spec_from_file_location("hybrid_h70_for_parity", str(H70_DIR / "hybrid_h70.py"))
        mod70 = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod70)
        series = [
            flat(20.0),
            flat(39.0),
            with_spikes({8: 100.0}),
            with_spikes({10: 100.0, 20: 100.0, 25: 100.0}),
            [15.0 + 0.8 * i + 3.0 * math.sin(i * 1.3) for i in range(30)],
            [40.0, 38.0, 41.0, 43.0, 42.5, 44.0, 45.5, 47.0, 46.0, 49.0, 51.0, 50.0, 53.0, 55.0, 54.0, 56.0, 58.0, 57.0, 60.0, 63.0, 61.0, 65.0, 67.0, 66.0, 69.0, 70.0, 68.0, 72.0, 75.0, 74.0],
        ]
        for d in series:
            old = mod70.event_scan(d)
            new = h.event_scan(d)
            self.assertEqual(len(new), 22)
            self.assertEqual([r["t"] for r in new], list(range(8, 30)))
            for a, b in zip(old, new):
                self.assertEqual(set(a.keys()), set(b.keys()))
                for k in ("t", "z", "D", "pred", "sigma", "alarm"):
                    self.assertEqual(a[k], b[k], k)
            old_trig = mod70.derive_trigger(d)
            trig = h.derive_arms(new, 8401)
            self.assertEqual(trig["all_events"], old_trig["event_alarms"])
            self.assertEqual(trig["first_event_alarm"], old_trig["first_event_alarm"])
            # H70's hybrid wake equals H71 hybrid wake under the same rule.
            self.assertEqual(trig["arms"]["hybrid"]["wake_start"], old_trig["wake_start"])


class TriggerTests(unittest.TestCase):
    def test_ols_extrapolation(self):
        self.assertAlmostEqual(h.ols_pred([1.0, 2.0, 3.0, 4.0]), 5.0)
        self.assertAlmostEqual(h.ols_pred([10.0, 12.0]), 14.0)
        with self.assertRaises(ValueError):
            h.ols_pred([1.0])

    def test_flat_series_has_no_alarm(self):
        scan = h.event_scan(flat(20.0))
        self.assertEqual([r["t"] for r in scan], list(range(8, 30)))
        self.assertTrue(all(r["alarm"] is False for r in scan))
        self.assertTrue(all(r["sigma"] == 3.0 for r in scan))
        trig = h.derive_arms(scan, 8401)
        self.assertEqual(trig["all_events"], [])
        self.assertEqual(trig["actionable_events"], [])
        self.assertIsNone(trig["first_actionable"])
        self.assertIsNone(trig["first_event_alarm"])
        self.assertFalse(trig["early_event"])
        arms = trig["arms"]
        self.assertEqual((arms["scheduled_only"]["trigger"], arms["scheduled_only"]["wake_start"], arms["scheduled_only"]["trigger_kind"]), (15, 16, "scheduled"))
        self.assertEqual(arms["event_only"], {"arm": "event_only", "seed": 8401, "trigger": None, "trigger_kind": "none", "wake_start": None, "state_key": None})
        self.assertEqual((arms["hybrid"]["trigger"], arms["hybrid"]["wake_start"], arms["hybrid"]["trigger_kind"], arms["hybrid"]["state_key"]), (15, 16, "scheduled", "8401_16"))

    def test_z_boundary_exactly_2_with_D_45_alarms_and_just_below_does_not(self):
        self.assertTrue(h.alarm_condition(2.0, 45.0))
        self.assertFalse(h.alarm_condition(math.nextafter(2.0, 0.0), 45.0))
        self.assertFalse(h.alarm_condition(2.0, math.nextafter(45.0, 0.0)))
        self.assertTrue(h.alarm_condition(2.0000001, 45.0000001))
        # Flat prior six at 39 -> forecast 39, sigma floor 3, z=(45-39)/3=2.0.
        d_at = with_spikes({10: 45.0}, base=39.0)
        row = h.event_scan(d_at)[10 - 8]
        self.assertEqual(row["z"], 2.0)
        self.assertEqual(row["sigma"], 3.0)
        self.assertTrue(row["alarm"])
        below = with_spikes({10: math.nextafter(45.0, 0.0)}, base=39.0)
        row_b = h.event_scan(below)[10 - 8]
        self.assertLess(row_b["z"], 2.0)
        self.assertFalse(row_b["alarm"])
        above = with_spikes({10: math.nextafter(45.0, math.inf)}, base=39.0)
        row_a = h.event_scan(above)[10 - 8]
        self.assertGreater(row_a["z"], 2.0)
        self.assertTrue(row_a["alarm"])

    def test_z_ge_2_alone_is_not_enough_D_must_reach_45_inclusive(self):
        # Flat prior six at 20 -> forecast 20, sigma 3, D=26 gives z exactly 2.0.
        d = with_spikes({10: 26.0}, base=20.0)
        row = h.event_scan(d)[10 - 8]
        self.assertEqual(row["z"], 2.0)
        self.assertFalse(row["alarm"])  # D=26 < 45
        below = h.event_scan(with_spikes({10: 44.999999}, base=20.0))[10 - 8]
        self.assertGreater(below["z"], 2.0)
        self.assertLess(below["D"], 45.0)
        self.assertFalse(below["alarm"])
        at = h.event_scan(with_spikes({10: 45.0}, base=20.0))[10 - 8]
        self.assertTrue(at["alarm"])  # D=45 inclusive

    def test_no_mean_ratio_filter(self):
        # Low demand ratio (45/39 = 1.154) still alarms ...
        low_ratio = h.event_scan(with_spikes({10: 45.0}, base=39.0))[10 - 8]
        self.assertAlmostEqual(low_ratio["D"] / 39.0, 45.0 / 39.0)
        self.assertTrue(low_ratio["alarm"])
        # ... while a huge ratio (44.999999/10 ~ 4.5) with D<45 does not.
        high_ratio = h.event_scan(with_spikes({10: 44.999999}, base=10.0))[10 - 8]
        self.assertGreater(high_ratio["D"] / 10.0, 4.4)
        self.assertFalse(high_ratio["alarm"])

    def test_sigma_floor_and_expanding_residual_formula(self):
        d = flat(20.0)
        self.assertTrue(all(r["sigma"] == 3.0 for r in h.event_scan(d)))
        # Non-flat window at t=8: y = D[2:8].
        d2 = [10.0, 12.0, 11.0, 15.0, 14.0, 13.0, 20.0, 20.0] + [20.0] * 22
        row = h.event_scan(d2)[0]
        y = d2[2:8]
        residuals = [y[i] - h.ols_pred(y[:i]) for i in range(2, 6)]
        self.assertEqual(len(residuals), 4)
        manual_sigma = max(math.sqrt(sum(e * e for e in residuals) / 3), 3.0)
        self.assertEqual(row["sigma"], manual_sigma)
        self.assertEqual(row["pred"], h.ols_pred(y))
        self.assertEqual(row["z"], (d2[8] - h.ols_pred(y)) / manual_sigma)
        self.assertGreater(manual_sigma, 3.0)
        # m-1=3 denominator, not m=4: sqrt(sum/4) would be smaller here.
        self.assertNotEqual(manual_sigma, math.sqrt(sum(e * e for e in residuals) / 4))

    def test_invalid_demand_rejected(self):
        with self.assertRaises(ValueError):
            h.event_scan([20.0] * 29)
        with self.assertRaises(ValueError):
            h.event_scan([20.0] * 31)
        bad = flat(20.0)
        bad[5] = float("nan")
        with self.assertRaises(ValueError):
            h.event_scan(bad)
        bad2 = flat(20.0)
        bad2[5] = float("inf")
        with self.assertRaises(ValueError):
            h.event_scan(bad2)

    def test_t_boundaries_8_9_14_15_16_24_25_29(self):
        cases = {
            8: dict(fa=8, wake=9, early=True, event_kind="event", hybrid_wake=9, hybrid_key="8401_9", n_states=2),
            9: dict(fa=9, wake=10, early=True, event_kind="event", hybrid_wake=10, hybrid_key="8401_10", n_states=2),
            14: dict(fa=14, wake=15, early=True, event_kind="event", hybrid_wake=15, hybrid_key="8401_15", n_states=2),
            15: dict(fa=15, wake=16, early=False, event_kind="event", hybrid_wake=16, hybrid_key="8401_16", n_states=1),
            16: dict(fa=16, wake=17, early=False, event_kind="event", hybrid_wake=16, hybrid_key="8401_16", n_states=2),
            24: dict(fa=24, wake=25, early=False, event_kind="event", hybrid_wake=16, hybrid_key="8401_16", n_states=2),
            25: dict(fa=None, wake=None, early=False, event_kind="none", hybrid_wake=16, hybrid_key="8401_16", n_states=1),
            29: dict(fa=None, wake=None, early=False, event_kind="none", hybrid_wake=16, hybrid_key="8401_16", n_states=1),
        }
        for t0, want in cases.items():
            with self.subTest(t0=t0):
                scan = h.event_scan(with_spikes({t0: 100.0}))
                trig = h.derive_arms(scan, 8401)
                self.assertIn(t0, trig["all_events"])
                self.assertEqual(trig["all_events"], [t0])
                self.assertEqual(trig["first_actionable"], want["fa"])
                if want["fa"] is None:
                    self.assertEqual(trig["actionable_events"], [])
                else:
                    self.assertEqual(trig["actionable_events"], [want["fa"]])
                self.assertEqual(trig["early_event"], want["early"])
                arms = trig["arms"]
                self.assertEqual((arms["scheduled_only"]["trigger"], arms["scheduled_only"]["wake_start"], arms["scheduled_only"]["state_key"]), (15, 16, "8401_16"))
                self.assertEqual((arms["event_only"]["trigger"], arms["event_only"]["wake_start"], arms["event_only"]["trigger_kind"]), (want["fa"], want["wake"], want["event_kind"]))
                self.assertEqual(arms["event_only"]["state_key"], None if want["wake"] is None else "8401_%d" % want["wake"])
                self.assertEqual((arms["hybrid"]["wake_start"], arms["hybrid"]["state_key"]), (want["hybrid_wake"], want["hybrid_key"]))
                self.assertLessEqual(arms["hybrid"]["wake_start"], 16)
                if want["fa"] is not None and want["fa"] <= 15:
                    self.assertEqual(arms["hybrid"], dict(arms["event_only"], arm="hybrid"))
                    self.assertEqual(arms["hybrid"]["trigger_kind"], "event")
                else:
                    self.assertEqual(arms["hybrid"]["trigger_kind"], "scheduled")
                    self.assertEqual(arms["hybrid"]["wake_start"], 16)
                states = h.states_needed({"8401": arms, "8402": h.arm_plan(8402, None), "8403": h.arm_plan(8403, None), "8404": h.arm_plan(8404, None), "8405": h.arm_plan(8405, None), "8406": h.arm_plan(8406, None)})
                seed1_states = [st for st in states if st["seed"] == 8401]
                self.assertEqual(len(seed1_states), want["n_states"])
                if want["fa"] is not None:
                    src = h.schedule_sources(want["wake"])
                    self.assertEqual(src[want["wake"]:want["wake"] + 5], ["llm"] * 5)
                    self.assertEqual(src.count("llm"), 5)
                else:
                    self.assertEqual(h.schedule_sources(None), ["baseline"] * 30)

    def test_multi_event_first_actionable_and_late_recording(self):
        scan = synthetic_scan([10, 15, 20, 25, 29])
        trig = h.derive_arms(scan, 8401)
        self.assertEqual(trig["all_events"], [10, 15, 20, 25, 29])
        self.assertEqual(trig["actionable_events"], [10, 15, 20])
        self.assertEqual(trig["first_actionable"], 10)
        self.assertEqual(trig["first_event_alarm"], 10)
        self.assertTrue(trig["early_event"])
        self.assertEqual(trig["arms"]["event_only"]["wake_start"], 11)
        self.assertEqual(trig["arms"]["hybrid"]["wake_start"], 11)
        self.assertEqual(trig["arms"]["hybrid"]["state_key"], "8401_11")
        # Only late events remain recorded, never actionable, never a wake.
        scan2 = synthetic_scan([25, 26, 29])
        trig2 = h.derive_arms(scan2, 8402)
        self.assertEqual(trig2["all_events"], [25, 26, 29])
        self.assertEqual(trig2["actionable_events"], [])
        self.assertIsNone(trig2["first_actionable"])
        self.assertEqual(trig2["arms"]["event_only"]["trigger_kind"], "none")
        self.assertIsNone(trig2["arms"]["event_only"]["wake_start"])
        self.assertFalse(trig2["early_event"])
        # t=15 event is recorded and actionable but not early; hybrid shares s16.
        trig3 = h.derive_arms(synthetic_scan([15, 16]), 8403)
        self.assertEqual(trig3["arms"]["event_only"]["trigger"], 15)
        self.assertEqual(trig3["arms"]["event_only"]["state_key"], "8403_16")
        self.assertEqual(trig3["arms"]["hybrid"]["trigger_kind"], "event")
        self.assertEqual(trig3["arms"]["hybrid"]["state_key"], "8403_16")
        self.assertFalse(trig3["early_event"])

    def test_hybrid_never_later_than_16(self):
        for fa in [None] + list(range(8, 25)):
            arms = h.arm_plan(8401, fa)
            self.assertLessEqual(arms["hybrid"]["wake_start"], 16)
            self.assertEqual(arms["scheduled_only"]["wake_start"], 16)
            if fa is None:
                self.assertIsNone(arms["event_only"]["wake_start"])
                self.assertEqual(arms["hybrid"]["trigger_kind"], "scheduled")
            else:
                self.assertEqual(arms["event_only"]["wake_start"], fa + 1)
                self.assertGreaterEqual(arms["event_only"]["wake_start"], 9)
                self.assertLessEqual(arms["event_only"]["wake_start"], 25)
                if fa <= 15:
                    self.assertEqual(arms["hybrid"]["wake_start"], fa + 1)
                    self.assertEqual(arms["hybrid"]["trigger_kind"], "event")
                else:
                    self.assertEqual(arms["hybrid"]["wake_start"], 16)
                    self.assertEqual(arms["hybrid"]["trigger_kind"], "scheduled")
        for bad in (-1, 0, 7, 25, 26, True, "15", 15.0):
            with self.assertRaises(ValueError):
                h.arm_plan(8401, bad)

    def test_derive_arms_rejects_bad_scan_window(self):
        with self.assertRaises(ValueError):
            h.derive_arms(synthetic_scan([])[:-1], 8401)
        with self.assertRaises(ValueError):
            h.derive_arms(list(reversed(synthetic_scan([]))), 8401)
        with self.assertRaises(ValueError):
            h.derive_arms([{"t": 9, "alarm": False}] + synthetic_scan([])[1:], 8401)


class SharingTests(unittest.TestCase):
    def _plans(self, fa_by_seed):
        return {str(seed): h.arm_plan(seed, fa_by_seed.get(seed)) for seed in S}

    def test_six_seed_state_sharing_relationships(self):
        fa = {8401: 14, 8402: 15, 8403: 16, 8404: 24, 8405: None, 8406: 20}
        plans = self._plans(fa)
        states = h.states_needed(plans)
        by_key = {st["state_key"]: st for st in states}
        self.assertEqual(set(by_key), {"8401_15", "8401_16", "8402_16", "8403_16", "8403_17", "8404_16", "8404_25", "8405_16", "8406_16", "8406_21"})
        expected_used = {
            "8401_15": ["event_only", "hybrid"],
            "8401_16": ["scheduled_only"],
            "8402_16": ["scheduled_only", "event_only", "hybrid"],
            "8403_16": ["scheduled_only", "hybrid"],
            "8403_17": ["event_only"],
            "8404_16": ["scheduled_only", "hybrid"],
            "8404_25": ["event_only"],
            "8405_16": ["scheduled_only", "hybrid"],
            "8406_16": ["scheduled_only", "hybrid"],
            "8406_21": ["event_only"],
        }
        for key, want in expected_used.items():
            self.assertEqual(by_key[key]["used_by"], want, key)
        for seed in S:
            self.assertIn("%d_16" % seed, by_key)
            if fa[seed] is not None and fa[seed] < 15:
                self.assertEqual(by_key["%d_%d" % (seed, fa[seed] + 1)]["used_by"], ["event_only", "hybrid"])
            else:
                self.assertEqual(plans[str(seed)]["hybrid"]["state_key"], "%d_16" % seed)
        for key, st in by_key.items():
            seed, s = key.split("_")
            s = int(s)
            self.assertEqual(st["seed"], int(seed))
            self.assertEqual(st["wake_start"], s)
            self.assertEqual(st["prompt_path"], "prompts/seed%s_s%d.txt" % (seed, s))
            self.assertEqual(st["answer_path"], "answers/seed%s_s%d.txt" % (seed, s))
        # Each unique state owns exactly one answer path; shared arms point to it.
        answer_paths = [st["answer_path"] for st in states]
        self.assertEqual(len(answer_paths), len(set(answer_paths)))
        total_arm_uses = sum(len(st["used_by"]) for st in states)
        triggered_event_arms = sum(1 for seed in S if fa[seed] is not None)
        self.assertEqual(total_arm_uses, 6 + triggered_event_arms + 6)
        self.assertEqual(len(states), 10)
        self.assertEqual(len(states), len(by_key))

    def test_max_unique_states_is_12(self):
        for mode in ("all_early", "mixed"):
            if mode == "all_early":
                fa = {seed: 8 + i for i, seed in enumerate(S)}
            else:
                fa = {8401: 8, 8402: 14, 8403: None, 8404: 24, 8405: 15, 8406: 17}
            states = h.states_needed(self._plans(fa))
            self.assertLessEqual(len(states), 12)
            if mode == "all_early":
                self.assertEqual(len(states), 12)
        states = h.states_needed({str(seed): h.arm_plan(seed, 8) for seed in S})
        self.assertEqual({st["state_key"] for st in states}, {k for seed in S for k in ("%d_9" % seed, "%d_16" % seed)})

    def test_schedule_sources_boundaries(self):
        for s in range(9, 26):
            src = h.schedule_sources(s)
            self.assertEqual(len(src), 30)
            self.assertEqual(src[s:s + 5], ["llm"] * 5)
            self.assertEqual(src.count("llm"), 5)
            self.assertEqual(src.count("baseline"), 25)
            self.assertTrue(all(x == "baseline" for i, x in enumerate(src) if not (s <= i < s + 5)))
            self.assertEqual(h.step_counts(src), {"llm": 5, "baseline": 25})
        self.assertEqual([i for i, x in enumerate(h.schedule_sources(16)) if x == "llm"], [16, 17, 18, 19, 20])
        self.assertEqual([i for i, x in enumerate(h.schedule_sources(9)) if x == "llm"], [9, 10, 11, 12, 13])
        self.assertEqual([i for i, x in enumerate(h.schedule_sources(25)) if x == "llm"], [25, 26, 27, 28, 29])
        self.assertEqual(h.schedule_sources(None), ["baseline"] * 30)
        self.assertEqual(h.step_counts(h.schedule_sources(None)), {"llm": 0, "baseline": 30})
        for bad in (8, 26, 0, -1, True, False, "16", 16.0, 25.5):
            with self.assertRaises(ValueError):
                h.schedule_sources(bad)

    def test_no_wake_event_only_is_gain_zero_not_beat(self):
        entries = {}
        for seed in S:
            entries[str(seed)] = entry(seed, 500.0, 500.0, n_llm=0, n_base=30, wake_start=None)
        summary = h.summarize_arm(entries)
        self.assertEqual(summary["n_valid"], 6)
        self.assertEqual(summary["n_beat"], 0)
        self.assertEqual(summary["mean_gain_pct"], 0.0)
        self.assertEqual(summary["median_gain_pct"], 0.0)
        self.assertFalse(summary["Q2_pass"])
        self.assertEqual(summary["n_untouched_valid"], 6)
        self.assertEqual(summary["n_triggered_valid"], 0)


class AnswerTests(unittest.TestCase):
    def test_valid_answer_accepted_inclusive_bounds(self):
        rows = orders_fixture()
        rows[0][0] = 0
        rows[4][10] = 3100.0
        text = answer_text(rows)
        orders, note = h.validate_answer(text)
        self.assertEqual(note, "ok")
        self.assertIsNotNone(orders)
        self.assertEqual(len(orders), 5)
        self.assertTrue(all(len(r) == 11 for r in orders))
        self.assertEqual(orders[0][0], 0.0)
        self.assertEqual(orders[4][10], 3100.0)
        s = h.bounds_summary(orders)
        self.assertEqual(s["out_of_bounds"], 0)
        self.assertEqual((s["min"], s["max"]), (0.0, 3100.0))
        # Surrounding whitespace/newlines are accepted; ints become floats.
        orders2, note2 = h.parse_orders("\n  " + answer_text() + "\n\t ")
        self.assertEqual(note2, "ok")
        self.assertTrue(all(type(v) is float for row in orders2 for v in row))

    def test_top_level_and_shape_rejections(self):
        rows = orders_fixture()
        cases = {
            "not json": "hello",
            "empty": "",
            "blank": "   \n\t",
            "json list": json.dumps(rows),
            "json string": json.dumps("orders"),
            "json number": "42",
            "json null": "null",
            "empty object": "{}",
            "extra key": json.dumps({"orders": rows, "note": "x"}),
            "wrong key": json.dumps({"orders_list": rows}),
            "padded key": json.dumps({" orders": rows}),
            "case key": json.dumps({"Orders": rows}),
            "orders not list": json.dumps({"orders": {"0": rows}}),
            "four rows": answer_text(rows[:4]),
            "six rows": answer_text(rows + [rows[0]]),
            "ten cols": answer_text([r[:10] for r in rows]),
            "twelve cols": answer_text([r + [1.0] for r in rows]),
            "row not list": json.dumps({"orders": [[0.0] * 11, "x", [0.0] * 11, [0.0] * 11, [0.0] * 11]}),
            "nested row": json.dumps({"orders": [[[0.0]], [0.0] * 11, [0.0] * 11, [0.0] * 11, [0.0] * 11]}),
            "duplicate top key": '{"orders": %s, "orders": %s}' % (json.dumps(rows), json.dumps(rows)),
            "trailing comma": '{"orders": %s,}' % json.dumps(rows),
            "single quotes": "{'orders': %s}" % json.dumps(rows),
            "double encoded": json.dumps(answer_text(rows)),
        }
        for name, text in cases.items():
            with self.subTest(name=name):
                got, note = h.parse_orders(text)
                self.assertIsNone(got, name)
                self.assertNotEqual(note, "ok")
                got2, note2 = h.validate_answer(text)
                self.assertIsNone(got2, name)
                self.assertNotEqual(note2, "ok")
        # Duplicate keys inside a nested object would also be rejected by the hook.
        nested_dup = '{"orders": [[{"a": 1, "a": 2}, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], ' + ", ".join([json.dumps([0.0] * 11)] * 4) + "]}"
        self.assertIsNone(h.parse_orders(nested_dup)[0])
        for not_text in (None, 123, 1.5, b"{}", {"orders": rows}, ["orders"], True):
            self.assertEqual(h.parse_orders(not_text), (None, "answer is not text"))
            self.assertEqual(h.validate_answer(not_text), (None, "answer is not text"))

    def test_cell_type_and_finite_rejections(self):
        bad_tokens = [
            "true", "false", "null", '"1"', '""', '"NaN"', "[1]", '{"x": 1}',
            "NaN", "Infinity", "-Infinity", "1e400", "-1e400", "1e309",
            str(10 ** 400), "-" + str(10 ** 400),
        ]
        for token in bad_tokens:
            with self.subTest(token=token[:24]):
                got, note = h.validate_answer(raw_answer(token))
                self.assertIsNone(got, token)
                self.assertNotEqual(note, "ok")
        # ints / simple decimals / scientific values inside bounds are fine.
        for token, expect in (("0", 0.0), ("3100", 3100.0), ("3100.0", 3100.0), ("1", 1.0), ("2.5", 2.5), ("1e-9", 1e-9), ("3.1e3", 3100.0)):
            with self.subTest(token=token):
                got, note = h.validate_answer(raw_answer(token))
                self.assertEqual(note, "ok", token)
                self.assertEqual(got[0][0], expect)

    def test_bounds_reject_out_of_range_never_clip(self):
        oob_tokens = ["-0.001", "-1", "-1e-9", "3100.0001", "3101", "1e5", "-3100"]
        for token in oob_tokens:
            with self.subTest(token=token):
                text = raw_answer(token)
                orders, note = h.parse_orders(text)
                self.assertIsNotNone(orders, "shape parses; bounds are enforced separately")
                self.assertEqual(h.bounds_summary(orders)["out_of_bounds"], 1)
                got, vnote = h.validate_answer(text)
                self.assertIsNone(got, token)
                self.assertIn("outside [0,3100]", vnote)
        # A single out-of-bounds cell anywhere rejects the whole answer.
        rows = orders_fixture()
        rows[4][10] = 3100.0001
        self.assertIsNone(h.validate_answer(answer_text(rows))[0])
        rows[4][10] = -0.0001
        got, note = h.validate_answer(answer_text(rows))
        self.assertIsNone(got)
        self.assertIn("outside [0,3100]", note)

    def test_no_markdown_extraction_or_repair(self):
        good = answer_text()
        wrapped = {
            "fenced json": "```json\n" + good + "\n```",
            "fenced plain": "```\n" + good + "\n```",
            "json prefix prose": "Here is the JSON:\n" + good,
            "answer prefix": "Answer: " + good,
            "trailing prose": good + "\nThis satisfies the constraints.",
            "two objects": good + good,
            "object in array": "[" + good + "]",
            "object in braces": "{" + good + "}",
            "comment": good + "\n// done",
            "bom not stripped by json": "\ufeff" + good,
        }
        for name, text in wrapped.items():
            with self.subTest(name=name):
                self.assertIsNone(h.parse_orders(text)[0], name)
                self.assertIsNone(h.validate_answer(text)[0], name)
        # utf-8-sig decoding (as finalize does when reading files) accepts a BOM-prefixed raw answer.
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "seed8401_s16.txt"
            raw_bytes = ("\ufeff" + good).encode("utf-8")
            p.write_bytes(raw_bytes)
            self.assertEqual(p.read_bytes(), raw_bytes)
            with open(p, encoding="utf-8-sig") as fh:
                decoded = fh.read()
            self.assertEqual(decoded, good)
            got, note = h.validate_answer(decoded)
            self.assertEqual(note, "ok")
            self.assertIsNotNone(got)
            # Reading and validating never rewrites the answer file.
            self.assertEqual(p.read_bytes(), raw_bytes)

    def test_validation_does_not_mutate_answer_text_or_rows(self):
        rows = orders_fixture()
        rows[2][3] = 3100.0
        text = answer_text(rows)
        snapshot_text = copy.deepcopy(text)
        snapshot_rows = copy.deepcopy(rows)
        got, note = h.validate_answer(text)
        self.assertEqual(note, "ok")
        self.assertEqual(text, snapshot_text)
        self.assertEqual(rows, snapshot_rows)
        got[0][0] = 999.0
        self.assertEqual(text, snapshot_text)
        self.assertEqual(rows, snapshot_rows)
        bad = raw_answer("3100.0001")
        snap_bad = copy.deepcopy(bad)
        self.assertIsNone(h.validate_answer(bad)[0])
        self.assertEqual(bad, snap_bad)


class ScoringTests(unittest.TestCase):
    def test_q2_four_beats_exact_mean_plus_one_percent_passes(self):
        e = entries_with([101.5, 101.5, 101.5, 101.5, 100.0, 100.0])
        s = h.summarize_arm(e)
        self.assertEqual(s["n_valid"], 6)
        self.assertEqual(s["n_beat"], 4)
        self.assertEqual(s["n_seeds"], 6)
        self.assertEqual(s["mean_gain_pct"], 1.0)
        self.assertEqual(s["median_gain_pct"], 1.5)
        self.assertTrue(s["Q2_pass"])
        self.assertEqual(s["n_triggered_valid"], 6)
        self.assertEqual(s["n_untouched_valid"], 0)

    def test_q2_just_below_fails_even_when_display_rounds_to_1_0(self):
        e = entries_with([101.4994, 101.4994, 101.4994, 101.4994, 100.0, 100.0])
        s = h.summarize_arm(e)
        self.assertEqual(s["n_beat"], 4)
        self.assertEqual(s["mean_gain_pct"], 1.0)  # float(Decimal('0.9996')) rounded to 3 dp displays 1.0
        self.assertFalse(s["Q2_pass"])
        self.assertLess(Decimal("0.9996"), h.ARM_MIN_MEAN_GAIN_PCT)
        s2 = h.summarize_arm(entries_with([101.49, 101.49, 101.49, 101.49, 100.0, 100.0]))
        self.assertEqual(s2["n_beat"], 4)
        self.assertEqual(s2["mean_gain_pct"], 0.993)
        self.assertFalse(s2["Q2_pass"])

    def test_q2_three_beats_fails_despite_high_mean(self):
        s = h.summarize_arm(entries_with([110.0, 110.0, 110.0, 100.0, 100.0, 100.0]))
        self.assertEqual(s["n_beat"], 3)
        self.assertEqual(s["mean_gain_pct"], 5.0)
        self.assertFalse(s["Q2_pass"])

    def test_ties_are_not_beats(self):
        s = h.summarize_arm(entries_with([106.0, 106.0, 100.0, 100.0, 100.0, 100.0]))
        self.assertEqual(s["n_beat"], 2)
        self.assertEqual(s["mean_gain_pct"], 2.0)
        self.assertFalse(s["Q2_pass"])
        s_flat = h.summarize_arm(entries_with([100.0] * 6))
        self.assertEqual(s_flat["n_beat"], 0)
        self.assertEqual(s_flat["mean_gain_pct"], 0.0)
        self.assertFalse(s_flat["Q2_pass"])

    def test_q2_requires_six_valid_entries(self):
        e = entries_with([101.5, 101.5, 101.5, 101.5, 100.0, None])
        s = h.summarize_arm(e)
        self.assertEqual(s["n_valid"], 5)
        self.assertEqual(s["n_beat"], 4)
        self.assertFalse(s["Q2_pass"])
        e2 = entries_with([110.0, 110.0, 110.0, 110.0, 110.0, 110.0])
        e2["8401"]["profit"] = None
        e2["8401"]["valid"] = False
        s2 = h.summarize_arm(e2)
        self.assertEqual(s2["n_valid"], 5)
        self.assertEqual(s2["n_beat"], 5)
        self.assertEqual(s2["mean_gain_pct"], 10.0)
        self.assertFalse(s2["Q2_pass"])
        s3 = h.summarize_arm(entries_with([None] * 6))
        self.assertEqual(s3["n_valid"], 0)
        self.assertEqual(s3["n_beat"], 0)
        self.assertIsNone(s3["mean_gain_pct"])
        self.assertIsNone(s3["median_gain_pct"])
        self.assertFalse(s3["Q2_pass"])

    def test_step_count_and_fallback_gates(self):
        e = entries_with([101.5, 101.5, 101.5, 101.5, 101.5, 101.5])
        e["8401"]["n_llm_steps"] = 4
        e["8401"]["n_baseline_steps"] = 26
        s = h.summarize_arm(e)
        self.assertEqual(s["n_valid"], 5)
        self.assertFalse(s["Q2_pass"])
        e2 = entries_with([101.5, 101.5, 101.5, 101.5, 101.5, 101.5])
        e2["8402"]["fallback"] = True
        s2 = h.summarize_arm(e2)
        self.assertEqual(s2["n_valid"], 5)
        self.assertFalse(s2["Q2_pass"])
        e3 = entries_with([101.5, 101.5, 101.5, 101.5, 101.5, 101.5])
        e3["8403"]["valid"] = False
        s3 = h.summarize_arm(e3)
        self.assertEqual(s3["n_valid"], 5)
        self.assertFalse(s3["Q2_pass"])

    def test_event_only_untouched_zeros_count_in_mean_but_not_beats(self):
        e = entries_with([101.5, 101.5, 101.5, 101.5, 100.0, 100.0])
        for seed in ("8405", "8406"):
            e[seed] = entry(int(seed), 100.0, B, n_llm=0, n_base=30)
        s = h.summarize_arm(e)
        self.assertEqual(s["n_valid"], 6)
        self.assertEqual(s["n_beat"], 4)
        self.assertEqual(s["n_triggered_valid"], 4)
        self.assertEqual(s["n_untouched_valid"], 2)
        self.assertEqual(s["mean_gain_pct"], 1.0)
        self.assertTrue(s["Q2_pass"])
        e2 = entries_with([101.4, 101.4, 101.4, 101.4, 100.0, 100.0])
        for seed in ("8405", "8406"):
            e2[seed] = entry(int(seed), 100.0, B, n_llm=0, n_base=30)
        s2 = h.summarize_arm(e2)
        self.assertEqual(s2["mean_gain_pct"], 0.933)  # 4*1.4/6 = 0.9333
        self.assertFalse(s2["Q2_pass"])
        e3 = {str(seed): entry(seed, 100.0, B, n_llm=0, n_base=30) for seed in S}
        s3 = h.summarize_arm(e3)
        self.assertEqual((s3["n_valid"], s3["n_beat"], s3["mean_gain_pct"], s3["Q2_pass"]), (6, 0, 0.0, False))

    def test_median_and_rounding(self):
        s = h.summarize_arm(entries_with([99.0, 100.0, 101.0, 102.0, 103.0, 104.0]))
        self.assertEqual(s["mean_gain_pct"], 1.5)
        self.assertEqual(s["median_gain_pct"], 1.5)
        self.assertEqual(s["n_beat"], 4)  # 101..104 beat 100; 100 is a tie
        s2 = h.summarize_arm(entries_with([101.1111] * 6))
        self.assertEqual(s2["mean_gain_pct"], 1.111)
        self.assertEqual(s2["median_gain_pct"], 1.111)
        self.assertTrue(s2["Q2_pass"])
        # Median from the three valid gains only when invalid entries exist.
        e = entries_with([101.0, 102.0, 103.0, None, None, None])
        s3 = h.summarize_arm(e)
        self.assertEqual(s3["median_gain_pct"], 2.0)
        self.assertEqual(s3["mean_gain_pct"], 2.0)

    def test_arm_summary_does_not_mutate_entries(self):
        e = entries_with([101.5, 101.5, 101.5, 101.5, 100.0, 100.0])
        snap = copy.deepcopy(e)
        h.summarize_arm(e)
        self.assertEqual(e, snap)


class Q3Tests(unittest.TestCase):
    def test_no_early_events_never_positive(self):
        fa = {8401: 15, 8402: 16, 8403: 24, 8404: None, 8405: None, 8406: 15}
        profits = {8401: {"hybrid": 1100.0, "scheduled_only": 1000.0}, 8402: {"hybrid": 1200.0, "scheduled_only": 1000.0}}
        sr = make_seed_results(fa, profits)
        q = h.q3_event_increment(sr)
        self.assertEqual(q["early_event_seeds"], [])
        self.assertEqual(q["n_early_event_seeds"], 0)
        self.assertFalse(q["positive_signal"])
        self.assertEqual(q["status"], "not_supported_or_insufficient")
        self.assertEqual(q["status"], h.Q3_NOT_SUPPORTED)
        self.assertIsNone(q["mean_delta_pp"])
        # t=15/16/24 are not early even if hybrid beats scheduled numerically.
        t15 = make_seed_results({8401: 15, 8402: 16}, {8401: {"hybrid": 2000.0, "scheduled_only": 1000.0}})
        self.assertEqual(h.q3_event_increment(t15)["status"], "not_supported_or_insufficient")

    def test_one_early_seed_is_insufficient(self):
        fa = {8401: 14, 8402: 15, 8403: 16, 8404: None}
        sr = make_seed_results(fa, {8401: {"hybrid": 1500.0, "scheduled_only": 1000.0}})
        q = h.q3_event_increment(sr)
        self.assertEqual(q["early_event_seeds"], [8401])
        self.assertEqual(q["n_early_event_seeds"], 1)
        self.assertFalse(q["positive_signal"])
        self.assertEqual(q["status"], "not_supported_or_insufficient")

    def test_two_early_seeds_positive_mean_gives_signal(self):
        fa = {8401: 10, 8402: 14, 8403: 16, 8404: None, 8405: 15, 8406: 24}
        sr = make_seed_results(fa, {
            8401: {"hybrid": 1050.0, "scheduled_only": 1000.0},
            8402: {"hybrid": 1030.0, "scheduled_only": 1000.0},
        })
        q = h.q3_event_increment(sr)
        self.assertEqual(q["early_event_seeds"], [8401, 8402])
        self.assertEqual(q["per_seed_delta_pp"], [
            {"seed": 8401, "hybrid_minus_scheduled_pct_points": 5.0},
            {"seed": 8402, "hybrid_minus_scheduled_pct_points": 3.0},
        ])
        self.assertEqual(q["mean_delta_pp"], 4.0)
        self.assertTrue(q["positive_signal"])
        self.assertEqual(q["status"], "event 通道有正增量信号")
        self.assertEqual(q["status"], h.Q3_POSITIVE_LABEL)
        self.assertEqual(q["missing_or_invalid"], [])

    def test_exact_zero_mean_is_not_positive(self):
        fa = {8401: 10, 8402: 14}
        sr = make_seed_results(fa, {
            8401: {"hybrid": 1020.0, "scheduled_only": 1000.0},
            8402: {"hybrid": 980.0, "scheduled_only": 1000.0},
        })
        q = h.q3_event_increment(sr)
        self.assertEqual(q["mean_delta_pp"], 0.0)
        self.assertFalse(q["positive_signal"])
        self.assertEqual(q["status"], "not_supported_or_insufficient")

    def test_positive_mean_with_one_negative_seed_still_positive(self):
        fa = {8401: 8, 8402: 14}
        sr = make_seed_results(fa, {
            8401: {"hybrid": 1050.0, "scheduled_only": 1000.0},
            8402: {"hybrid": 990.0, "scheduled_only": 1000.0},
        })
        q = h.q3_event_increment(sr)
        self.assertEqual(q["mean_delta_pp"], 2.0)
        self.assertTrue(q["positive_signal"])
        self.assertEqual(q["status"], h.Q3_POSITIVE_LABEL)
        self.assertEqual([x["hybrid_minus_scheduled_pct_points"] for x in q["per_seed_delta_pp"]], [5.0, -1.0])

    def test_early_seed_with_invalid_arm_blocks_signal(self):
        fa = {8401: 10, 8402: 14}
        sr = make_seed_results(fa, {
            8401: {"hybrid": 1500.0, "scheduled_only": 1000.0},
            8402: {"hybrid": 1500.0, "scheduled_only": 1000.0},
        })
        sr["8402"]["arms"]["hybrid"].update(valid=False, profit=None)
        q = h.q3_event_increment(sr)
        self.assertEqual(q["early_event_seeds"], [8401, 8402])
        self.assertEqual(q["missing_or_invalid"], [8402])
        self.assertFalse(q["positive_signal"])
        self.assertEqual(q["status"], "not_supported_or_insufficient")
        self.assertEqual(q["per_seed_delta_pp"], [{"seed": 8401, "hybrid_minus_scheduled_pct_points": 50.0}])

    def test_delta_normalized_by_each_seed_Bstar(self):
        fa = {8401: 10, 8402: 14}
        sr = make_seed_results(
            fa,
            {8401: {"hybrid": 1100.0, "scheduled_only": 1050.0}, 8402: {"hybrid": 2100.0, "scheduled_only": 2060.0}},
            {8401: 1000.0, 8402: 2000.0},
        )
        q = h.q3_event_increment(sr)
        self.assertEqual([x["hybrid_minus_scheduled_pct_points"] for x in q["per_seed_delta_pp"]], [5.0, 2.0])
        self.assertEqual(q["mean_delta_pp"], 3.5)
        self.assertTrue(q["positive_signal"])
        self.assertEqual(q["status"], h.Q3_POSITIVE_LABEL)

    def test_early_definition_is_strictly_t_lt_15(self):
        fa = {8401: 8, 8402: 14, 8403: 15, 8404: 16, 8405: 24, 8406: None}
        q = h.q3_event_increment(make_seed_results(fa))
        self.assertEqual(q["early_event_seeds"], [8401, 8402])
        self.assertEqual(q["n_early_event_seeds"], 2)

    def test_summarize_h71_structure_and_identity_when_no_early(self):
        fa = {8401: 15, 8402: 16, 8403: 24, 8404: None, 8405: None, 8406: 20}
        plans = {str(seed): h.arm_plan(seed, fa.get(seed)) for seed in S}
        states = h.states_needed(plans)
        profits = {
            8401: {"hybrid": 1050.0, "scheduled_only": 1000.0},
            8402: {"event_only": 1100.0},
            8406: {"event_only": 1300.0},
            8403: {"event_only": 1200.0},
        }
        sr = make_seed_results(fa, profits)
        out = h.summarize_h71(sr, states)
        self.assertEqual(set(out["arms"]), set(h.ARMS))
        for arm in h.ARMS:
            for key in ("n_valid", "n_beat", "n_seeds", "mean_gain_pct", "median_gain_pct", "Q2_pass"):
                self.assertIn(key, out["arms"][arm])
            self.assertEqual(out["arms"][arm]["n_seeds"], 6)
        self.assertEqual(out["early_event_seeds"], [])
        self.assertFalse(out["Q3_event_increment"]["positive_signal"])
        self.assertEqual(out["Q3_event_increment"]["status"], "not_supported_or_insufficient")
        self.assertEqual(out["unique_state_count"], len(states))
        self.assertEqual(out["shared_keys"], [st["state_key"] for st in states if len(st["used_by"]) >= 2])
        for seed in S:
            hk = plans[str(seed)]["hybrid"]["state_key"]
            sk = plans[str(seed)]["scheduled_only"]["state_key"]
            self.assertEqual(hk, sk)  # constructed identity when no early event
            self.assertEqual(hk, "%d_16" % seed)
        # All t=8..24 early pattern -> positive structure when data satisfies it.
        fa2 = {8401: 10, 8402: 14, 8403: 16, 8404: None, 8405: 15, 8406: 24}
        plans2 = {str(seed): h.arm_plan(seed, fa2.get(seed)) for seed in S}
        states2 = h.states_needed(plans2)
        sr2 = make_seed_results(fa2, {
            8401: {"hybrid": 1050.0, "scheduled_only": 1000.0},
            8402: {"hybrid": 1030.0, "scheduled_only": 1000.0},
        })
        out2 = h.summarize_h71(sr2, states2)
        self.assertEqual(out2["early_event_seeds"], [8401, 8402])
        self.assertTrue(out2["Q3_event_increment"]["positive_signal"])
        self.assertEqual(out2["Q3_event_increment"]["status"], "event 通道有正增量信号")


class ScriptSafetyTests(unittest.TestCase):
    def test_scripts_import_without_gym_or_blind_execution(self):
        blind_run = importlib.import_module("blind_run")
        blind_finalize = importlib.import_module("blind_finalize")
        self.assertEqual(blind_run.SEEDS, h.SEEDS)
        self.assertEqual(blind_run.SEEDS, [8401, 8402, 8403, 8404, 8405, 8406])
        self.assertEqual(blind_finalize.SEEDS, h.SEEDS)
        self.assertEqual(blind_finalize.ARMS, h.ARMS)
        self.assertNotIn("gym_invmgmt", sys.modules)
        self.assertNotIn("agents", sys.modules)
        self.assertNotIn("gymnasium", sys.modules)

    def test_replay_rejects_bad_inputs_before_loading_env(self):
        bf = importlib.import_module("blind_finalize")
        good = orders_fixture()
        with self.assertRaises(ValueError):
            bf.replay(8401, 8, good)
        with self.assertRaises(ValueError):
            bf.replay(8401, 26, good)
        with self.assertRaises(ValueError):
            bf.replay(8401, True, good)
        with self.assertRaises(ValueError):
            bf.replay(8401, 16, [row[:10] for row in good])
        with self.assertRaises(ValueError):
            bf.replay(8401, 16, good[:4])
        with self.assertRaises(ValueError):
            bf.replay(8401, 16, "not a matrix")
        nan_rows = [list(r) for r in good]
        nan_rows[2][3] = float("nan")
        with self.assertRaises(ValueError):
            bf.replay(8401, 16, nan_rows)
        high = [list(r) for r in good]
        high[0][0] = 3100.0001
        with self.assertRaises(ValueError):
            bf.replay(8401, 16, high)
        low = [list(r) for r in good]
        low[4][10] = -0.0001
        with self.assertRaises(ValueError):
            bf.replay(8401, 16, low)
        # All rejections above happen before the lazy gym/agent import.
        self.assertNotIn("gym_invmgmt", sys.modules)
        self.assertNotIn("agents", sys.modules)

    def test_no_blind_run_artifacts_exist_yet(self):
        self.assertFalse((HERE / "plan.json").exists())
        self.assertFalse((HERE / "results_h71.json").exists())
        self.assertFalse((HERE / "cost_h71_all.json").exists())
        for sub in ("prompts", "states", "answers"):
            d = HERE / sub
            self.assertTrue((not d.exists()) or list(d.iterdir()) == [], sub)

    def test_seed_audit_is_clean_and_machine_readable(self):
        audit = json.loads((HERE / "seed_audit.json").read_text(encoding="utf-8"))
        self.assertEqual(audit["targets"], [8401, 8402, 8403, 8404, 8405, 8406])
        self.assertEqual(audit["verdict"], "clean")
        self.assertEqual(audit["summary"]["seedContextOccurrences"], 0)
        self.assertEqual(audit["summary"]["rangeContextHits"], 0)
        self.assertEqual(audit["summary"]["plainIntegerNeedsReview"], 0)
        self.assertEqual(audit["conflicts"], [])
        self.assertEqual(audit["scope"]["parseWarnings"], [])
        self.assertGreater(audit["scope"]["filesScanned"], 100)
        for seed in audit["targets"]:
            self.assertEqual(audit["summary"]["perSeed"][str(seed)]["seed_context_hits"], 0)
        # Every literal occurrence is recorded with a classification and is non-seed numeric data.
        self.assertGreater(audit["summary"]["totalLiteralOccurrences"], 0)
        for occ in audit["occurrences"]:
            self.assertNotEqual(occ["classification"], "seed_context")
            self.assertIn(occ["file"], {"tsbad-001/out/p54-taxi-test-scores.csv", "tsbad-001/out/p54-taxi.json"})

    def test_extract_cost_script_static_contract(self):
        src = (HERE / "extract_cost_h71_all.mjs").read_text(encoding="utf-8")
        self.assertIn('label.startsWith("H71 ")', src)
        self.assertIn("cost_h71_all.json", src)
        for role in ("builder", "coordinator", "readers", "verifier", "unclassified"):
            self.assertIn(role, src)
        for needle in ("missingUsage", "duplicateLabels", "START_TOKENS = 4327967", "TOTAL_GATE_TOKENS = 6100000", "ROLE_TARGETS = { builder: 250000, coordinator: 900000, readers: 1000000, verifier: 350000 }"):
            self.assertIn(needle, src)
        # Node syntax itself is checked separately with `node --check`.


if __name__ == "__main__":
    unittest.main(verbosity=2)
