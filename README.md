# Rubik's Cube solver — make.fun bounty entry

Bounty: **Build the best Rubik's Cube solver, 29 November 2026**
(`rubiks-cube-solver-01-run-20261129`, deadline 2026-12-02 20:00 Asia/Shanghai)

## Local result (practice set, kit scorer)

- **Score: 706,888 / 1,000,000** (house baseline two-phase 1.0.0: 564,967)
- Per-instance moves vs par: i001 16/14, i002 19/15, i003 16/14, i004 20/14,
  i005 17/16, i006 20/14, i007 20/14, i008 19/15, i009 20/16, i010 20/15
- `passed: 1`, `answered: 10/10`
- Deterministic: two runs write byte-identical outputs (verified with `diff -r`)
- Runtime: ~18 s per run on this machine (limit 60 s); repo 29,133 bytes (limit 1 MiB)

## How it works

Herbert Kociemba's two-phase algorithm, run on **three choices of the UD axis**
(the subgroup `<U,D,R2,F2,L2,B2>` depends on which pair of opposite faces is
"UD"). For each cube the program:

1. Builds the two-phase tables once (`initTables`).
2. Pass A: on each axis (UD, RL, FB), searches for a solution of at most 21
   moves with a 1,000,000-node budget.
3. Pass B: for cubes still at 18+ moves, one long pass per axis
   (12,000,000 nodes) targeting a solution strictly shorter than the best
   found so far.
4. Every candidate solution is verified by replaying it on the cube before
   it is accepted; a safety fallback (the baseline's first solution, ≤22
   moves) covers the case where no search finds anything.

Changing the UD axis is done by rotating the whole cube in space
(3-D facelet rotation) and renaming colours so the centres match the
standard convention, solving the rotated cube, and pulling the moves back
through the inverse face map. This is what finds the short solutions the
single-axis search misses (e.g. i003: 16 moves via the FB axis, i005:
17 moves via the RL axis).

Determinism: every search is bounded by a **node count, never by the clock**,
so two runs write identical bytes. No network, no clock reads, no files
outside `/bot`, `/input`, `/output`, `/tmp`.

## Files

- `main.ts` — the entry point (Node 22, erasable TypeScript only): driver,
  whole-cube rotations, multi-pass node-budget schedule, replay verification.
- `cube.mjs`, `twophase.mjs` — the two-phase core: make.fun's house baseline
  two-phase 1.0.0, derived from cubejs 1.3.2 (MIT; see `NOTICE`).
- `LICENSE` (MIT), `NOTICE` (attribution for the baseline/cubejs code).

## How to grade locally

Docker is not available in this environment, so the official command
(`node cli/makefun.mjs grade-local --kit . --bot <repo> --driver docker`)
was replicated with the same layout (bot dir, practice input, kit scorer):

```sh
KIT=<kit dir>   # rubiks-cube-solver-01-run-20261129-kit
rm -rf out scores && mkdir -p out scores
MAKEFUN_INPUT_DIR=$KIT/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
MAKEFUN_OUTPUT_DIR=out MAKEFUN_REFERENCE_DIR=$KIT/practice/reference \
  MAKEFUN_SCORES_DIR=scores node $KIT/program/scorer/score.ts
cat scores/scores.json
```

## What was tried and dropped

- A continued two-phase search with much larger node budgets flattens out
  (~707k at 20M nodes/axis): the two-phase optimum for these cubes is
  mostly 19–20 moves.
- An optimal IDA* search with pattern databases (5- and 6-piece corner/edge
  PDBs, plus the two-phase pruning tables) was prototyped and measured:
  the combined heuristic is only 9 at the roots, and IDA* node counts grow
  ~14x per depth bound (7.2M nodes at bound 13, >20M at bound 14), so
  proving/finding depth-15+ solutions is infeasible in the 60 s budget.
  The PDB work is not in this entry; the entry is the multi-axis
  two-phase search above.
