// Entry point: Node 22 runs `node main.ts`. It reads every instance of a set
// from MAKEFUN_INPUT_DIR (default /input), solves each cube, and writes the
// move string to MAKEFUN_OUTPUT_DIR/<id>/solution.txt (default /output),
// creating the directories itself. One run answers the whole set; the search
// is node-budgeted, never clock-budgeted, so two runs write the same bytes.
//
// Budget: each cube is solved from up to 8 viewpoints (as given, its inverse,
// and 6 whole-cube rotations) with a fixed node budget per view, keeping the
// shortest solution. The whole set stays far inside the 60-second wall.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets } from './cube.ts';
import { initTables, movesToString, solve, solveMulti } from './twophase.ts';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const NODES_PER_VIEW = Number(process.env.MAKEFUN_NODES_PER_VIEW ?? '10000000');
const ROTATIONS = Number(process.env.MAKEFUN_ROTATIONS ?? '6');

initTables();
for (const id of readdirSync(I).sort()) {
  const text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = fromFacelets(text);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const { moves } = solveMulti(cube, { nodesPerView: NODES_PER_VIEW, maxLength: 22, rotations: ROTATIONS });
  // Safety net: a multi-view search that finds nothing still has to answer.
  // One generous single-view search almost always finds a solution; if even
  // that fails the empty string is written rather than leaving the instance
  // unanswered.
  const finalMoves = moves ?? solve(cube, { nodes: 50000000, maxLength: 22 }).moves ?? [];
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (finalMoves.length ? movesToString(finalMoves) : '') + '\n');
}
