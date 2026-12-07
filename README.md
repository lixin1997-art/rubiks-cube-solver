# Rubik's Cube Solver

Entry for the make.fun bounty **"Build the best Rubik's Cube solver, 6 December 2026"**
(https://make.fun/bounty/rubiks-cube-solver-01-run-20261206).

A Kociemba two-phase solver in plain TypeScript, written from the published
method. No dependencies, nothing installed at run time.

## How it works

- `cube.ts` — cubie model (corner/edge permutation + orientation), the 18
  quarter/half turns, Kociemba facelet conversion, and the 24 whole-cube
  rotations.
- `twophase.ts` — the two-phase search. Phase 1 drives a cube into the
  subgroup `<U, D, R2, F2, L2, B2>` by iterative deepening, pruned by the
  slice/flip and slice/twist tables; phase 2 finishes inside the subgroup,
  pruned by the slice/UR-to-DF and slice/URF-to-DLF tables. All move and
  pruning tables are built at run time from the cube model.
- `main.ts` — reads every instance in `MAKEFUN_INPUT_DIR` (default `/input`),
  solves each cube from up to 8 viewpoints (as given, its inverse, and 6
  whole-cube rotations) with a fixed node budget per view, keeps the
  shortest solution, and writes `MAKEFUN_OUTPUT_DIR/<id>/solution.txt`.

The search is node-budgeted, never clock-budgeted, so two runs on the same
set write byte-identical output.

## Practice-set score (kit scorer, 10 cubes)

| config | score | wall |
| --- | --- | --- |
| house two-phase 1.0.0 baseline | 585,405 | ~2 s |
| this solver, 300k nodes/view | 665,931 | ~5 s |
| this solver, 1M nodes/view | 677,436 | ~9 s |
| this solver, 5M nodes/view | 696,672 | ~20 s |
| this solver, **10M nodes/view (default)** | **712,089** | ~36 s |

The default (10M nodes/view, 6 rotations) runs in ~35 s of the 60-second wall while beating the house baseline by ~127k points. Solutions average ~19–20 moves on the practice set (scrambles
16–18 moves, par 14–16).

## Run it

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22 runs `main.ts` directly as TypeScript; no build step.

## Tests

During development the solver was verified against the kit's own reference
model (`program/scorer/checker/cube.mjs`): model agreement on 200 random
cubes, facelet round-trip on 200, inverse round-trip on 50, all 24 rotations
distinct and correct, and 30 random scrambles solved single-view (avg 19.2
moves, worst 22) plus 20 solved multi-view (avg 19.6, worst 22). The test
harness lives next to the kit in the workspace; the entry itself is just the
four files above.
