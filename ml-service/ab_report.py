"""Group A (adaptive) vs Group B (standard tutor): the /study A/B comparison.

Reads the study data from MongoDB and writes one folder per run to
ab-reports/<time>/:
  report.html        the short version: the main results on one page that opens offline
  participants.csv   one row per study participant (every status), for SPSS / R / Excel
  problems.csv       one row per participant × tutoring problem
  test_answers.csv   one row per pre-/post-test answer
  summary.json       every statistic, also the ones report.html leaves out

Who counts: only participants with status "completed" (they did the pre-test,
the tutoring, NASA-TLX, SUS and the post-test). Everyone else appears in the
progress overview and the CSV files, but not in the comparisons. Researcher
test runs (ST-codes) are left out unless --include-tests.

Statistics: descriptives are always shown. The tests (Mann–Whitney U, Hedges' g,
ANCOVA, Wilcoxon) are added only once both groups have MIN_N_FOR_TESTS
completed participants. With fewer, a p-value says nothing.

Usage, from the repo root:
  npm run ab-report                       # real participants (LRN-codes)
  npm run ab-report -- --include-tests    # also ST test runs, e.g. to check a test session
  npm run ab-report -- --demo             # made-up participants, to preview the page
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import shutil
import subprocess
import tempfile
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from pymongo import MongoClient
from scipy import stats

from mongo import mongo_uri

ROOT = Path(__file__).resolve().parent
TEMPLATE = ROOT / "ab_report_template.html"
PLACEHOLDER = "__REPORT_DATA__"

# Must match the study (frontend/lib/studyTests.ts, studyTask.ts, backend/src/models.ts).
GROUPS = ["adaptive", "control"]  # shown as Group A and Group B, like the /study header
TEST_ITEMS = 8  # questions per test form
STUDY_PROBLEMS = 12  # tutoring problems
STAGES = ["consent", "anxiety", "pretest", "camera", "tutoring", "tlx", "sus", "tam", "comments", "posttest"]
TLX_SCALES = ["mental", "physical", "temporal", "performance", "effort", "frustration"]

# The group comparisons get tests only from this many completed participants per group.
MIN_N_FOR_TESTS = 5


# ---------- loading ----------


def load_raw(uri: str, include_tests: bool) -> dict:
    db = MongoClient(uri, serverSelectionTimeoutMS=3000).get_default_database()
    who = {} if include_tests else {"isTest": {"$ne": True}}
    participants = list(db.studyparticipants.find(who, {"_id": 0}).sort("seq", 1))
    if include_tests:  # real participants first, then the test runs
        participants.sort(key=lambda p: (bool(p.get("isTest")), p["seq"]))
    ids = [p["participantId"] for p in participants]
    mine = {"participantId": {"$in": ids}}
    busy: Counter[str] = Counter()
    for coll in (db.hints, db.chatmessages):
        for row in coll.find({**mine, "fallback": True}, {"participantId": 1}):
            busy[row["participantId"]] += 1
    return {
        "database": db.name,
        "participants": participants,
        "testanswers": list(db.testanswers.find(mine, {"_id": 0})),
        "problemevents": list(db.problemevents.find(mine, {"_id": 0}).sort("t", 1)),
        "busy": busy,
    }


# ---------- per participant ----------


def score(answers: list[dict]) -> dict:
    return {
        "answered": len(answers),
        "correct": sum(a["correct"] for a in answers),
        "dontKnow": sum(a["dontKnow"] for a in answers),
        "minutes": round(sum(a["answeredAt"] - a["shownAt"] for a in answers) / 60_000, 2) if answers else None,
    }


def normalized_change(pre: int, post: int, top: int = TEST_ITEMS) -> float | None:
    """Marx & Cummings (2007): gain as a share of what could still be gained (or lost).
    Undefined (None) when both tests are at the floor or both at the ceiling."""
    if pre == post:
        return None if pre in (0, top) else 0.0
    return (post - pre) / (top - pre) if post > pre else (post - pre) / pre


def problem_rows(events: list[dict]) -> list[dict]:
    """One row per tutoring problem shown, in order."""
    by_no: dict[int, list[dict]] = defaultdict(list)
    for e in events:
        if isinstance(e.get("problemNo"), (int, float)):
            by_no[int(e["problemNo"])].append(e)
    rows = []
    for no in sorted(by_no):
        evs = sorted(by_no[no], key=lambda e: e["t"])
        shown = next((e for e in evs if e["type"] == "shown"), evs[0])
        end = next((e for e in evs if e["type"] in ("solved", "skipped", "unfinished")), None)
        kinds = Counter(e["type"] for e in evs)
        rows.append(
            {
                "no": no,
                "id": shown.get("problemId"),
                "difficulty": shown.get("difficulty"),
                "outcome": end["type"] if end else "open",
                "seconds": round((end["t"] - shown["t"]) / 1000, 1) if end else None,
                # Empty "answers" are not wrong answers (the star score ignores them too).
                "wrong": sum(1 for e in evs if e["type"] == "attempt" and not e.get("correct") and (e.get("answer") or "").strip()),
                # These events are logged only when real help arrived ("Tutor busy" notices are not).
                "hints": kinds["hint"],
                "chats": kinds["chat"],
                "nudges": kinds["nudge"],
                "offered": kinds["nudge-offered"],
                "accepted": kinds["nudge-accepted"],
                "dismissed": kinds["nudge-dismissed"],
                "expired": kinds["nudge-expired"],
                "helpAccepted": dict(Counter(e.get("help") or "unknown" for e in evs if e["type"] == "nudge-accepted")),
            }
        )
    return rows


def stage_time(p: dict, stage: str) -> datetime | None:
    return next((s["at"] for s in p.get("progress") or [] if s.get("stage") == stage), None)


def stage_note(p: dict, stage: str) -> str | None:
    return next((s.get("note") for s in p.get("progress") or [] if s.get("stage") == stage), None)


def build_participant(p: dict, answers: list[dict], events: list[dict], busy: int) -> dict:
    pid = p["participantId"]
    pre = score([a for a in answers if a["test"] == "pre"])
    post = score([a for a in answers if a["test"] == "post"])
    problems = problem_rows(events)
    started, ended = stage_time(p, "tutoring"), stage_time(p, "tlx")
    if started and ended:
        tutoring_min = (ended - started).total_seconds() / 60
    elif problems and events:  # ended early: from the problem events
        tutoring_min = (events[-1]["t"] - events[0]["t"]) / 60_000
    else:
        tutoring_min = None
    solved = [r for r in problems if r["outcome"] == "solved"]
    help_accepted: Counter[str] = Counter()
    for r in problems:
        help_accepted.update(r["helpAccepted"])
    tlx = p.get("tlx") or {}
    sus = p.get("sus") or {}
    stage = p.get("stage") or "consent"
    completed = p.get("status") == "completed"
    # The short demo (/study?demo, always a test run) has fewer quiz questions, and one per tutoring problem.
    short = completed and bool(p.get("isTest")) and pre["answered"] < TEST_ITEMS
    return {
        "id": pid,
        "isTest": bool(p.get("isTest")),
        "group": p["abGroup"],
        "testOrder": p.get("testOrder"),
        "status": p.get("status"),
        "stage": stage,
        "reached": STAGES.index(stage) + (1 if completed else 0) if stage in STAGES else 0,
        "joined": p["createdAt"].isoformat() if p.get("createdAt") else None,
        "camera": stage_note(p, "tutoring"),  # "face-ok" | "skipped"
        "tutoringEnd": stage_note(p, "tlx") or ("ended-early" if p.get("status") == "ended-early" and stage == "tutoring" else None),
        "pre": pre["correct"] if pre["answered"] else None,
        "post": post["correct"] if post["answered"] else None,
        "quizTotal": pre["answered"] if short else TEST_ITEMS,
        "problemsTotal": pre["answered"] if short else STUDY_PROBLEMS,
        "preAnswered": pre["answered"],
        "postAnswered": post["answered"],
        "preDontKnow": pre["dontKnow"],
        "postDontKnow": post["dontKnow"],
        "preMinutes": pre["minutes"],
        "postMinutes": post["minutes"],
        "gain": post["correct"] - pre["correct"] if completed else None,
        "normChange": normalized_change(pre["correct"], post["correct"]) if completed else None,
        "tutoringMinutes": round(tutoring_min, 2) if tutoring_min is not None else None,
        "shown": len(problems),
        "solved": len(solved),
        "skipped": sum(r["outcome"] == "skipped" for r in problems),
        "unfinished": sum(r["outcome"] in ("unfinished", "open") for r in problems),
        "wrong": sum(r["wrong"] for r in problems),
        "secondsPerSolved": round(float(np.median([r["seconds"] for r in solved])), 1) if solved else None,
        "hints": sum(r["hints"] for r in problems),
        "chats": sum(r["chats"] for r in problems),
        "nudgeHelp": sum(r["nudges"] for r in problems),
        "help": sum(r["hints"] + r["chats"] + r["nudges"] for r in problems),
        "offered": sum(r["offered"] for r in problems),
        "accepted": sum(r["accepted"] for r in problems),
        "dismissed": sum(r["dismissed"] for r in problems),
        "expired": sum(r["expired"] for r in problems),
        "helpAccepted": dict(help_accepted),
        "busy": busy,
        "tlx": {k: tlx.get(k) for k in [*TLX_SCALES, "raw"]} if tlx.get("raw") is not None else None,
        "tlxRaw": tlx.get("raw"),
        "sus": sus.get("score"),
        "problems": problems,
        "skills": {
            test: {a["skill"]: ("dk" if a["dontKnow"] else int(a["correct"])) for a in answers if a["test"] == test}
            for test in ("pre", "post")
        },
    }


# ---------- statistics ----------


def describe(values: list[float]) -> dict:
    v = np.asarray(values, dtype=float)
    n = len(v)
    if n == 0:
        return {"n": 0}
    sd = float(v.std(ddof=1)) if n > 1 else None
    half = float(stats.t.ppf(0.975, n - 1) * sd / math.sqrt(n)) if n > 1 else None
    return {
        "n": n,
        "mean": float(v.mean()),
        "sd": sd,
        "median": float(np.median(v)),
        "min": float(v.min()),
        "max": float(v.max()),
        "ciLow": float(v.mean() - half) if half is not None else None,
        "ciHigh": float(v.mean() + half) if half is not None else None,
    }


def hedges_g(a: np.ndarray, b: np.ndarray) -> tuple[float, float, float] | None:
    na, nb = len(a), len(b)
    pooled = math.sqrt(((na - 1) * a.var(ddof=1) + (nb - 1) * b.var(ddof=1)) / (na + nb - 2))
    if pooled == 0:
        return None
    g = (1 - 3 / (4 * (na + nb) - 9)) * (a.mean() - b.mean()) / pooled
    se = math.sqrt((na + nb) / (na * nb) + g**2 / (2 * (na + nb)))
    return float(g), float(g - 1.96 * se), float(g + 1.96 * se)


def compare(rows: list[dict], key, min_n: int) -> dict:
    """Group A vs Group B on one outcome. key: a field name or a function of the row."""
    get = key if callable(key) else (lambda r: r.get(key))
    values = {g: [get(r) for r in rows if r["group"] == g] for g in GROUPS}
    values = {g: [float(v) for v in vs if v is not None] for g, vs in values.items()}
    out: dict = {g: describe(vs) for g, vs in values.items()}
    a, b = (np.asarray(values[g]) for g in GROUPS)
    out["diff"] = float(a.mean() - b.mean()) if len(a) and len(b) else None
    out["tested"] = len(a) >= min_n and len(b) >= min_n
    if out["tested"]:
        if np.ptp(np.concatenate([a, b])) > 0:
            mw = stats.mannwhitneyu(a, b, alternative="two-sided")
            out["U"], out["p"] = float(mw.statistic), float(mw.pvalue)
        else:
            out["U"], out["p"] = None, 1.0
        g = hedges_g(a, b)
        if g:
            out["g"], out["gLow"], out["gHigh"] = g
    return out


def ancova(rows: list[dict], min_n: int) -> dict | None:
    """post = b0 + b1·pre + b2·(Group A): the group difference on the post-test at equal pre-test."""
    n_by = Counter(r["group"] for r in rows)
    if min(n_by[g] for g in GROUPS) < min_n:
        return None
    pre = np.array([r["pre"] for r in rows], dtype=float)
    post = np.array([r["post"] for r in rows], dtype=float)
    is_a = np.array([r["group"] == GROUPS[0] for r in rows], dtype=float)
    X = np.column_stack([np.ones(len(rows)), pre, is_a])
    if np.linalg.matrix_rank(X) < 3:
        return None
    beta, *_ = np.linalg.lstsq(X, post, rcond=None)
    resid = post - X @ beta
    df = len(rows) - 3
    sigma2 = float(resid @ resid) / df
    cov = sigma2 * np.linalg.inv(X.T @ X)
    se = math.sqrt(cov[2, 2])
    tcrit = float(stats.t.ppf(0.975, df))
    t = float(beta[2] / se) if se > 0 else float("inf")
    return {
        "n": len(rows),
        "df": df,
        "groupEffect": float(beta[2]),
        "ciLow": float(beta[2] - tcrit * se),
        "ciHigh": float(beta[2] + tcrit * se),
        "t": t,
        "p": float(2 * stats.t.sf(abs(t), df)),
        "preSlope": float(beta[1]),
        "adjusted": {
            g: float(beta[0] + beta[1] * pre.mean() + beta[2] * (g == GROUPS[0])) for g in GROUPS
        },
    }


def within_group(rows: list[dict], min_n: int) -> dict:
    """Did each group improve from pre- to post-test? (Wilcoxon signed-rank.)"""
    out = {}
    for g in GROUPS:
        mine = [r for r in rows if r["group"] == g]
        diffs = np.array([r["post"] - r["pre"] for r in mine], dtype=float)
        entry: dict = {"n": len(mine), "improved": int((diffs > 0).sum()), "same": int((diffs == 0).sum()), "worse": int((diffs < 0).sum())}
        if len(mine) >= min_n:
            entry["p"] = float(stats.wilcoxon(diffs).pvalue) if np.any(diffs != 0) else 1.0
        out[g] = entry
    return out


OUTCOMES = [
    # (key, section, label, unit, which way is better, axis domain or None = from the data)
    ("gain", "learning", "Learning gain (post − pre)", "questions", "higher", None),
    ("normChange", "learning", "Normalized change", "share", "higher", [-1, 1]),
    ("post", "learning", "Post-test score", "of 8", "higher", [0, TEST_ITEMS]),
    ("pre", "learning", "Pre-test score (baseline)", "of 8", None, [0, TEST_ITEMS]),
    ("solved", "tutoring", "Problems solved", "of 12", "higher", [0, STUDY_PROBLEMS]),
    ("wrong", "tutoring", "Wrong answers", "answers", "lower", None),
    ("secondsPerSolved", "tutoring", "Time per solved problem (median)", "s", None, None),
    ("tutoringMinutes", "tutoring", "Time in the tutoring", "min", None, None),
    ("help", "tutoring", "Help received (hints + chat + check-ins)", "replies", None, None),
    ("tlxRaw", "experience", "NASA-TLX workload (raw)", "0–100", "lower", [0, 100]),
    ("sus", "experience", "SUS usability", "0–100", "higher", [0, 100]),
]


def build_payload(raw: dict, *, include_tests: bool, demo: bool, min_n: int) -> dict:
    answers_by: dict[str, list[dict]] = defaultdict(list)
    for a in raw["testanswers"]:
        answers_by[a["participantId"]].append(a)
    events_by: dict[str, list[dict]] = defaultdict(list)
    for e in raw["problemevents"]:
        events_by[e["participantId"]].append(e)
    everyone = [
        build_participant(p, answers_by[p["participantId"]], events_by[p["participantId"]], raw["busy"][p["participantId"]])
        for p in raw["participants"]
        if p.get("abGroup") in GROUPS
    ]
    rows = [r for r in everyone if r["status"] == "completed"]

    outcomes = []
    for key, section, label, unit, better, domain in OUTCOMES:
        outcomes.append(
            {
                "key": key,
                "section": section,
                "label": label,
                "unit": unit,
                "better": better,
                "domain": domain,
                **compare(rows, key, min_n),
                "values": {g: [{"id": r["id"], "v": r[key]} for r in rows if r["group"] == g and r[key] is not None] for g in GROUPS},
            }
        )
    tlx_scales = [
        {
            "key": s,
            **compare(rows, lambda r, s=s: r["tlx"][s] if r["tlx"] else None, min_n),
            "values": {g: [{"id": r["id"], "v": r["tlx"][s]} for r in rows if r["group"] == g and r["tlx"]] for g in GROUPS},
        }
        for s in TLX_SCALES
    ]

    # Each test question's skill, in test order (both forms ask the skills in the same order).
    skill_pos: dict[str, int] = {}
    for a in raw["testanswers"]:
        if a.get("skill"):
            skill_pos.setdefault(a["skill"], a.get("position") or 99)
    skills = sorted(skill_pos, key=skill_pos.get)

    problem_meta: dict[int, dict] = {}
    for r in rows:
        for pr in r["problems"]:
            problem_meta.setdefault(pr["no"], {"no": pr["no"], "id": pr["id"], "difficulty": pr["difficulty"]})

    # Form check: are forms A and B equally hard? (Pooled over pre and post and both groups.)
    form_scores: dict[str, list[int]] = defaultdict(list)
    completed_ids = {r["id"] for r in rows}
    per_test: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for a in raw["testanswers"]:
        if a["participantId"] in completed_ids:
            per_test[(a["participantId"], a["test"])].append(a)
    for answers in per_test.values():
        form_scores[answers[0]["form"]].append(sum(x["correct"] for x in answers))

    return {
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "database": raw.get("database"),
        "demo": demo,
        "includeTests": include_tests,
        "minN": min_n,
        "testItems": TEST_ITEMS,
        "studyProblems": STUDY_PROBLEMS,
        "stages": STAGES,
        "groups": GROUPS,
        "participants": everyone,
        "completed": {g: sum(r["group"] == g for r in rows) for g in GROUPS},
        "outcomes": outcomes,
        "tlxScales": tlx_scales,
        "ancova": ancova(rows, min_n),
        "withinGroup": within_group(rows, min_n),
        "skills": skills,
        "problems": [problem_meta[k] for k in sorted(problem_meta)],
        "formCheck": {f: describe(v) for f, v in sorted(form_scores.items())},
    }


# ---------- made-up data (--demo) ----------

# Copied from frontend/lib/studyTask.ts and studyTests.ts, only to make the demo data look real.
DEMO_PROBLEMS = [
    ("add-47-38", "easy"), ("percent-of-25-120", "easy"), ("seq-arith-5-7", "easy"), ("marbles-3-5", "easy"),
    ("linear-4-7-8", "medium"), ("frac-add-1-3-3-4", "medium"), ("discount-80-25", "medium"),
    ("triangle-65-48", "medium"), ("handshakes-8", "medium"),
    ("bat-and-ball", "hard"), ("lily-pads", "hard"), ("monty-hall", "hard"),
]
DEMO_SKILLS = ["algebra", "fractions", "discount", "triangle", "pairs", "bat-ball", "doubling", "monty-hall"]


def demo_raw(seed: int = 7) -> dict:
    """Invented participants in the same shape as the MongoDB documents, so the
    whole pipeline runs on them. The adaptive group is made to learn a bit more."""
    rng = np.random.default_rng(seed)
    t0 = datetime(2026, 12, 1, 9, 0, tzinfo=timezone.utc)
    plan = ["completed"] * 15 + ["in-progress", "ended-early", "completed", "ended-early"]
    participants, answers, events = [], [], []
    for i, status in enumerate(plan):
        seq = i + 1
        pid = f"LRN{seq:03d}"
        group = GROUPS[(i + (i // 4)) % 2]  # balanced-ish, like the blocks
        order = ["AB", "BA"][(i // 2) % 2]
        adaptive = group == "adaptive"
        ability = rng.normal(0, 1)
        joined = t0 + timedelta(hours=seq * 3)
        stage = {"completed": "posttest", "in-progress": "pretest", "ended-early": "tutoring"}[status]
        time_up = status == "completed" and rng.random() < 0.35
        last = STAGES.index(stage)
        clock = joined
        progress = []
        for s in STAGES[: last + 1]:
            note = None
            if s == "tutoring":
                note = "skipped" if rng.random() < 0.1 else "face-ok"
            if s == "tlx":
                note = "time-up" if time_up else "all-done"
            progress.append({"stage": s, "at": clock, **({"note": note} if note else {})})
            tutoring_min = 20 if time_up else float(rng.uniform(11, 19.5))
            clock += timedelta(minutes={"consent": 2, "anxiety": 1, "pretest": 6, "camera": 1, "tutoring": tutoring_min, "tlx": 2, "sus": 2, "tam": 3, "comments": 2}.get(s, 6))
        p = {
            "participantId": pid, "seq": seq, "isTest": False, "abGroup": group, "testOrder": order,
            "status": status, "stage": stage, "progress": progress, "createdAt": joined,
        }
        # Pre-/post-test: harder skills later; post a bit better, more so for the adaptive group.
        for test, form, boost in (("pre", order[0], 0.0), ("post", order[1], 0.55 + (0.45 if adaptive else 0))):
            if STAGES.index("pretest" if test == "pre" else "posttest") > last or (test == "post" and status != "completed"):
                continue
            if status == "in-progress" and test == "pre":
                continue
            shown = int((joined + timedelta(minutes=3)).timestamp() * 1000)
            for pos, skill in enumerate(DEMO_SKILLS, start=1):
                logit = 1.2 - 0.45 * pos + 0.9 * ability + boost
                correct = rng.random() < 1 / (1 + math.exp(-logit))
                dont_know = not correct and rng.random() < 0.25
                took = int(rng.uniform(20, 90) * 1000)
                answers.append({
                    "participantId": pid, "test": test, "form": form, "itemId": f"{form}-{skill}", "skill": skill,
                    "position": pos, "answer": "" if dont_know else "x", "dontKnow": dont_know, "correct": bool(correct),
                    "shownAt": shown, "answeredAt": shown + took,
                })
                shown += took + 1500
        if STAGES.index("tutoring") <= last and status != "in-progress":
            t = int(progress[STAGES.index("tutoring")]["at"].timestamp() * 1000)
            stop_after = int(rng.integers(9, 12)) if time_up else 12 if status == "completed" else int(rng.integers(2, 6))
            for no, (prob_id, diff) in enumerate(DEMO_PROBLEMS[:stop_after], start=1):
                base = {"participantId": pid, "sessionId": f"s-{pid}", "problemNo": no, "problemId": prob_id, "difficulty": diff}
                events.append({**base, "type": "shown", "t": t})
                hardness = {"easy": 0.3, "medium": 1.0, "hard": 2.0}[diff]
                wrong = int(rng.poisson(max(0.05, hardness - 0.4 * ability)))
                for _ in range(int(rng.poisson(0.35 * hardness))):
                    t += int(rng.uniform(10, 40) * 1000)
                    events.append({**base, "type": "hint", "t": t})
                for _ in range(int(rng.poisson(0.25 * hardness))):
                    t += int(rng.uniform(10, 40) * 1000)
                    events.append({**base, "type": "chat", "t": t})
                if adaptive:
                    for _ in range(int(rng.poisson(0.5 * hardness))):
                        t += int(rng.uniform(10, 30) * 1000)
                        events.append({**base, "type": "nudge-offered", "t": t, "help": "hint"})
                        outcome = rng.choice(["accepted", "dismissed", "expired"], p=[0.55, 0.25, 0.2])
                        help_kind = str(rng.choice(["hint", "steps", "fun", "easier"], p=[0.4, 0.3, 0.15, 0.15]))
                        t += int(rng.uniform(3, 12) * 1000)
                        events.append({**base, "type": f"nudge-{outcome}", "t": t, "help": help_kind})
                        if outcome == "accepted":
                            events.append({**base, "type": "nudge", "t": t + 9000, "help": help_kind})
                for _ in range(wrong):
                    t += int(rng.uniform(15, 50) * 1000)
                    events.append({**base, "type": "attempt", "t": t, "answer": "1", "correct": False})
                t += int(rng.uniform(15, 60) * 1000 * (1 + hardness))
                skip = rng.random() < 0.08 * hardness
                if not skip:
                    events.append({**base, "type": "attempt", "t": t, "answer": "1", "correct": True})
                last_problem = no == stop_after
                end = "unfinished" if last_problem and (status != "completed" or time_up) else ("skipped" if skip else "solved")
                events.append({**base, "type": end, "t": t})
                t += 8000
        if status == "completed":
            tlx = {s: int(np.clip(round(rng.normal(55 - (6 if adaptive else 0) - 8 * ability, 18) / 5) * 5, 0, 100)) for s in TLX_SCALES}
            tlx["physical"] = int(np.clip(round(rng.normal(15, 10) / 5) * 5, 0, 100))
            tlx["raw"] = round(sum(tlx[s] for s in TLX_SCALES) / 6, 1)
            p["tlx"] = tlx
            p["sus"] = {"score": float(np.clip(round(rng.normal(72 + (4 if adaptive else 0), 11) / 2.5) * 2.5, 0, 100))}
        participants.append(p)
    busy = Counter({p["participantId"]: int(rng.poisson(0.4)) for p in participants})
    return {"database": "made-up (--demo)", "participants": participants, "testanswers": answers, "problemevents": events, "busy": busy}


# ---------- output ----------

CSV_COLUMNS = [
    "id", "isTest", "group", "testOrder", "status", "stage", "joined", "camera", "tutoringEnd",
    "pre", "post", "gain", "normChange", "preDontKnow", "postDontKnow", "preMinutes", "postMinutes",
    "tutoringMinutes", "shown", "solved", "skipped", "unfinished", "wrong", "secondsPerSolved",
    "hints", "chats", "nudgeHelp", "help", "offered", "accepted", "dismissed", "expired", "busy",
]


def write_outputs(payload: dict, raw: dict, out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=False)
    with (out_dir / "participants.csv").open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow([*CSV_COLUMNS, *(f"tlx_{s}" for s in TLX_SCALES), "tlx_raw", "sus"])
        for r in payload["participants"]:
            group = {"adaptive": "A-adaptive", "control": "B-control"}[r["group"]]
            tlx = r["tlx"] or {}
            w.writerow([group if c == "group" else r[c] for c in CSV_COLUMNS] + [tlx.get(s) for s in [*TLX_SCALES, "raw"]] + [r["sus"]])
    with (out_dir / "problems.csv").open("w", newline="") as f:
        cols = ["no", "id", "difficulty", "outcome", "seconds", "wrong", "hints", "chats", "nudges", "offered", "accepted", "dismissed", "expired"]
        w = csv.writer(f)
        w.writerow(["participant", "group", "status", *cols])
        for r in payload["participants"]:
            for pr in r["problems"]:
                w.writerow([r["id"], r["group"], r["status"], *(pr[c] for c in cols)])
    with (out_dir / "test_answers.csv").open("w", newline="") as f:
        cols = ["participantId", "test", "form", "position", "itemId", "skill", "answer", "dontKnow", "correct", "shownAt", "answeredAt"]
        w = csv.writer(f)
        w.writerow(cols)
        ids = {r["id"] for r in payload["participants"]}
        for a in sorted(raw["testanswers"], key=lambda a: (a["participantId"], a["test"] != "pre", a.get("position") or 0)):
            if a["participantId"] in ids:
                w.writerow([a.get(c) for c in cols])
    (out_dir / "summary.json").write_text(json.dumps(payload, indent=1, default=str))

    template = TEMPLATE.read_text()
    if template.count(PLACEHOLDER) != 1:
        raise RuntimeError(f"{TEMPLATE.name} must contain {PLACEHOLDER} exactly once")
    data = json.dumps(payload, separators=(",", ":"), default=str).replace("</", "<\\/")
    html = out_dir / "report.html"
    html.write_text(template.replace(PLACEHOLDER, data))
    return html


def find_chrome() -> str | None:
    mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    names = [mac, "google-chrome", "chromium", "chromium-browser", "chrome"]
    return next((found for name in names if (found := shutil.which(name))), None)


def print_pdf(html: Path, pdf: Path) -> None:
    """report.html as a PDF, printed by Chrome in the background (its own empty profile)."""
    chrome = find_chrome()
    if not chrome:
        raise RuntimeError("Google Chrome is needed to make the PDF")
    subprocess.run(
        [
            chrome, "--headless", "--disable-gpu", "--no-first-run", "--no-pdf-header-footer",
            f"--user-data-dir={pdf.parent / 'chrome'}", f"--print-to-pdf={pdf}", html.resolve().as_uri(),
        ],
        check=True, capture_output=True, timeout=25,
    )


def report_pdf() -> bytes:
    """The report on the real participants right now, for the start page's download."""
    raw = load_raw(mongo_uri(None), include_tests=False)
    payload = build_payload(raw, include_tests=False, demo=False, min_n=MIN_N_FOR_TESTS)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        html = write_outputs(payload, raw, Path(tmp) / "report")
        pdf = Path(tmp) / "report.pdf"
        print_pdf(html, pdf)
        return pdf.read_bytes()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--mongo-uri")
    parser.add_argument("--include-tests", action="store_true", help="also count ST test runs")
    parser.add_argument("--demo", action="store_true", help="made-up participants instead of the database")
    parser.add_argument("--min-n", type=int, default=MIN_N_FOR_TESTS, help="completed participants per group before tests are shown")
    parser.add_argument("--out", type=Path, default=ROOT / "ab-reports")
    args = parser.parse_args()

    if args.demo:
        raw = demo_raw()
    else:
        uri = mongo_uri(args.mongo_uri)
        print(f"[ab-report] reading study data from {uri.split('@')[-1]}")
        raw = load_raw(uri, args.include_tests)
    payload = build_payload(raw, include_tests=args.include_tests, demo=args.demo, min_n=args.min_n)

    status = Counter((r["group"], r["status"]) for r in payload["participants"])
    for g, letter in zip(GROUPS, "AB"):
        print(
            f"[ab-report] Group {letter} ({g}): {status[(g, 'completed')]} completed, "
            f"{status[(g, 'in-progress')]} in progress, {status[(g, 'ended-early')]} ended early"
        )
    if not payload["participants"]:
        print("[ab-report] no study participants yet" + ("" if args.include_tests else " (test runs are left out: --include-tests)"))
    suffix = "-demo" if args.demo else ("-with-tests" if args.include_tests else "")
    html = write_outputs(payload, raw, args.out / f"{datetime.now():%Y%m%d-%H%M%S}{suffix}")
    print(f"[ab-report] open {html}")


if __name__ == "__main__":
    main()
