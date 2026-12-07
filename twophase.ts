// Herbert Kociemba's two-phase algorithm for the 3x3x3, implemented here from
// the published description of the method: phase 1 drives a cube into the
// subgroup <U, D, R2, F2, L2, B2> (edges oriented, middle slice fixed), phase 2
// solves inside that subgroup. Coordinates, move tables and pruning tables are
// built at run time from the cube model; the search is iterative deepening
// with a fixed node budget, so it never reads the clock and two runs of the
// same input write the same bytes.
//
// Coordinates (Kociemba): twist (corner orientation, 3^7), flip (edge
// orientation, 2^11), FRtoBR (the four middle-slice edges: which four slots
// they sit in, C(12,4)=495, times their order, 24), URFtoDLF (six corners,
// P(8,6)=20160), URtoDF (six U/D edges among the eight U/D slots,
// P(8,6)=20160), URtoUL and UBtoDF (three edges each, 1320), and corner
// parity. Phase 1 prunes on (slice, flip) and (slice, twist); phase 2 prunes
// on (slice-permutation, URFtoDLF, parity) and (slice-permutation, URtoDF,
// parity).

import { BASIC, Cube, allRotations, fromFacelets, moveName, toFacelets } from './cube.ts';
import type { Rotation } from './cube.ts';

// ---------------------------------------------------------------- combinatorics

const Cnk = (n: number, k: number): number => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};

const factorial = (n: number): number => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};

const rotateLeft = (a: number[], l: number, r: number): void => {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
};

const rotateRight = (a: number[], l: number, r: number): void => {
  const t = a[r];
  for (let i = r; i > l; i--) a[i] = a[i - 1];
  a[l] = t;
};

// ---------------------------------------------------------------- coordinates

interface PermIndex {
  get(cube: Cube): number;
  set(cube: Cube, index: number): Cube;
}

/**
 * The index of a subset of the corners (corners=true) or edges: the cubies
 * start..end, encoded as a combination part (which slots they occupy) times
 * a permutation part (their order in those slots). With fromEnd the
 * combination is read from the far end, which is how the slice edges are
 * counted. Cubies outside the subset are left as -1 by set(); get() ignores
 * them, and applying moves keeps the -1s moving with the permutation, so the
 * index stays consistent.
 */
function permutationIndex(corners: boolean, start: number, end: number, fromEnd = false): PermIndex {
  const maxOur = end - start;
  const maxB = factorial(maxOur + 1);
  const maxAll = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array<number>(maxOur + 1).fill(0);
  return {
    set(cube: Cube, index: number): Cube {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = (cube as unknown as Record<string, number[]>)[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= maxOur; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) {
          rotateRight(our, 0, j);
          k--;
        }
      }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = Cnk(maxAll - j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[maxOur - x];
            a -= c;
            x--;
          }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = Cnk(j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[x];
            a -= c;
            x--;
          }
        }
      }
      return cube;
    },
    get(cube: Cube): number {
      const perm = (cube as unknown as Record<string, number[]>)[name];
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0;
      let b = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(maxAll - j, x + 1);
            our[maxOur - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(j, x + 1);
            our[x] = perm[j];
            x++;
          }
        }
      }
      for (let j = maxOur; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) {
          rotateLeft(our, 0, j);
          k++;
        }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

const COORD = {
  twist: {
    set(cube: Cube, twist: number): Cube {
      let parity = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = twist % 3;
        twist = (twist / 3) | 0;
        cube.co[i] = ori;
        parity += ori;
      }
      cube.co[7] = (3 - (parity % 3)) % 3;
      return cube;
    },
    get(cube: Cube): number {
      let v = 0;
      for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
      return v;
    },
  },
  flip: {
    set(cube: Cube, flip: number): Cube {
      let parity = 0;
      for (let i = 10; i >= 0; i--) {
        const ori = flip % 2;
        flip = (flip / 2) | 0;
        cube.eo[i] = ori;
        parity += ori;
      }
      cube.eo[11] = (2 - (parity % 2)) % 2;
      return cube;
    },
    get(cube: Cube): number {
      let v = 0;
      for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
      return v;
    },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

const cornerParity = (cube: Cube): number => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

// ---------------------------------------------------------------- tables

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_FRtoBR = 11880;
const N_SLICE1 = 495;
const N_SLICE2 = 24;
const N_URFtoDLF = 20160;
const N_URtoDF = 20160;
const N_URtoUL = 1320;
const N_UBtoDF = 1320;

// A quarter turn is an odd permutation of the corners, a half turn is even.
const parityAfter = (parity: number, m: number): number => (m % 3 === 1 ? parity : 1 - parity);

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/**
 * The moves allowed after a move of face f: never the same face twice, and
 * opposite faces only in the order U then D, R then L, F then B. `last` is a
 * face index, 6 for "no previous move".
 */
function nextMoves(phase2: boolean, last: number): Int8Array {
  const out: number[] = [];
  const pool = phase2 ? MOVES2 : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
  for (const m of pool) {
    const face = (m / 3) | 0;
    if (last === 6 || (face !== last && face !== last - 3)) out.push(m);
  }
  return Int8Array.from(out);
}
const NEXT1: Int8Array[] = [];
const NEXT2: Int8Array[] = [];
for (let last = 0; last < 7; last++) {
  NEXT1.push(nextMoves(false, last));
  NEXT2.push(nextMoves(true, last));
}

interface Tables {
  twist: Int32Array;
  flip: Int32Array;
  FRtoBR: Int32Array;
  URFtoDLF: Int32Array;
  URtoDF: Int32Array;
  URtoUL: Int32Array;
  UBtoDF: Int32Array;
  merge: Int32Array;
  sliceTwist: Uint8Array;
  sliceFlip: Uint8Array;
  sliceURFtoDLFParity: Uint8Array;
  sliceURtoDFParity: Uint8Array;
}

let T: Tables | null = null;

function moveTable(corners: boolean, coord: keyof typeof COORD, size: number): Int32Array {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  for (let i = 0; i < size; i++) {
    (COORD[coord] as PermIndex).set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube.multiply(BASIC[j]);
        table[i * 18 + j * 3 + k] = (COORD[coord] as PermIndex).get(cube);
      }
      cube.multiply(BASIC[j]);
    }
  }
  return table;
}

function pruningTable(size: number, moves: number[], next: (i: number, m: number) => number): Uint8Array {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let done = 1;
  for (let depth = 0; done < size; depth++) {
    for (let i = 0; i < size; i++) {
      if (table[i] !== depth) continue;
      for (const m of moves) {
        const j = next(i, m);
        if (table[j] === 255) {
          table[j] = depth + 1;
          done++;
        }
      }
    }
  }
  return table;
}

/** Builds every table once. */
export function initTables(): Tables {
  if (T) return T;
  const twist = moveTable(true, 'twist', N_TWIST);
  const flip = moveTable(false, 'flip', N_FLIP);
  const FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  const URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  const URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  const URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  const UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);
  // merge[urtoul * 336 + ubtodf] = the URtoDF coordinate of the cube that has
  // both, valid in the subgroup where the two three-edge sets sit in the
  // eight U/D slots (there each is one of 336 values).
  const merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            v = -1;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      merge[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }
  const all = Array.from({ length: 18 }, (_, m) => m);
  const sliceTwist = pruningTable(N_SLICE1 * N_TWIST, all, (i, m) => {
    const slice = i % N_SLICE1;
    const twist0 = (i / N_SLICE1) | 0;
    return twist[twist0 * 18 + m] * N_SLICE1 + ((FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  const sliceFlip = pruningTable(N_SLICE1 * N_FLIP, all, (i, m) => {
    const slice = i % N_SLICE1;
    const flip0 = (i / N_SLICE1) | 0;
    return flip[flip0 * 18 + m] * N_SLICE1 + ((FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  const sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (URFtoDLF[c * 18 + m] * N_SLICE2 + FRtoBR[slice * 18 + m]) * 2 + parityAfter(parity, m);
  });
  const sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (URtoDF[c * 18 + m] * N_SLICE2 + FRtoBR[slice * 18 + m]) * 2 + parityAfter(parity, m);
  });
  T = { twist, flip, FRtoBR, URFtoDLF, URtoDF, URtoUL, UBtoDF, merge, sliceTwist, sliceFlip, sliceURFtoDLFParity, sliceURtoDFParity };
  return T;
}

// ---------------------------------------------------------------- search

export interface SolveResult {
  /** Move numbers on the cube given, or null when none was found. */
  moves: number[] | null;
  /** Search nodes spent. */
  nodes: number;
}

/** The seven coordinates of a cube, for testing the tables. */
export function coordValues(cube: Cube): { twist: number; flip: number; frtobr: number; urftodlf: number; urtoul: number; ubtodf: number; urtodf: number; parity: number } {
  const urtoul = COORD.URtoUL.get(cube);
  const ubtodf = COORD.UBtoDF.get(cube);
  const t = initTables();
  // The merge table only covers subgroup states, where each three-edge
  // coordinate is one of 336 values; elsewhere there is no URtoDF coordinate.
  const urtodf = urtoul < 336 && ubtodf < 336 ? t.merge[urtoul * 336 + ubtodf] : -1;
  return {
    twist: COORD.twist.get(cube),
    flip: COORD.flip.get(cube),
    frtobr: COORD.FRtoBR.get(cube),
    urftodlf: COORD.URFtoDLF.get(cube),
    urtoul,
    ubtodf,
    urtodf,
    parity: cornerParity(cube),
  };
}

/**
 * The shortest solution of `cube` found within `nodes` search nodes and
 * `maxLength` moves: phase 1 by iterative deepening into the subgroup, then
 * phase 2 inside it. Keeps the best solution seen; deterministic.
 */
export function solve(cube: Cube, { maxLength = 22, nodes = Infinity }: { maxLength?: number; nodes?: number } = {}): SolveResult {
  const t = initTables();
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  const path = new Int8Array(64);
  let best: number[] | null = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  // Local aliases for the hot loop.
  const flipT = t.flip;
  const twistT = t.twist;
  const frtobrT = t.FRtoBR;
  const urftodlfT = t.URFtoDLF;
  const urtodfT = t.URtoDF;
  const urtoulT = t.URtoUL;
  const ubtodfT = t.UBtoDF;
  const mergeT = t.merge;
  const sliceFlipT = t.sliceFlip;
  const sliceTwistT = t.sliceTwist;
  const sliceURtoDFT = t.sliceURtoDFParity;
  const sliceURFtoDLFT = t.sliceURFtoDLFParity;

  const dist1 = (flip: number, twist: number, slice: number): number =>
    Math.max(sliceFlipT[N_SLICE1 * flip + slice], sliceTwistT[N_SLICE1 * twist + slice]);
  const dist2 = (urtodf: number, urftodlf: number, frtobr: number, parity: number): number =>
    Math.max(sliceURtoDFT[(N_SLICE2 * urtodf + frtobr) * 2 + parity], sliceURFtoDLFT[(N_SLICE2 * urftodlf + frtobr) * 2 + parity]);

  function phase2(depth: number, togo: number, urtodf: number, urftodlf: number, frtobr: number, parity: number, last: number): boolean {
    if (++spent > nodes) {
      stop = true;
      return false;
    }
    const d = dist2(urtodf, urftodlf, frtobr, parity);
    if (d > togo) return false;
    if (togo === 0) return true;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, urtodfT[urtodf * 18 + m], urftodlfT[urftodlf * 18 + m], frtobrT[frtobr * 18 + m], parityAfter(parity, m), (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1: number): void {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = urftodlfT[urftodlf * 18 + m];
      frtobr = frtobrT[frtobr * 18 + m];
      parity = parityAfter(parity, m);
      urtoul = urtoulT[urtoul * 18 + m];
      ubtodf = ubtodfT[ubtodf * 18 + m];
    }
    const urtodf = mergeT[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth: number, togo: number, flip: number, twist: number, slice: number, last: number): void {
    if (++spent > nodes) {
      stop = true;
      return;
    }
    const d = dist1(flip, twist, slice);
    if (d > togo) return;
    if (togo === 0) {
      if (d === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, flipT[flip * 18 + m], twistT[twist * 18 + m], (frtobrT[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}

// ---------------------------------------------------------------- multi-view

const invertMoves = (moves: number[]): number[] => {
  const out = new Array<number>(moves.length);
  for (let i = 0; i < moves.length; i++) {
    const m = moves[moves.length - 1 - i];
    out[i] = (m / 3 | 0) * 3 + (m % 3 === 1 ? 1 : 2 - (m % 3));
  }
  return out;
};

export const movesToString = (moves: number[]): string => moves.map(moveName).join(' ');

/**
 * Solves `cube` from several viewpoints and keeps the shortest solution:
 * the cube as given, its inverse (a solution of the inverse, inverted,
 * solves the cube), and whole-cube rotations. Every view gets the same fixed
 * node budget, views run in a fixed order, so the answer is deterministic.
 * `views` caps how many rotations are tried (0 = identity and inverse only).
 */
export function solveMulti(
  cube: Cube,
  { nodesPerView = 120000, maxLength = 22, rotations = 6 }: { nodesPerView?: number; maxLength?: number; rotations?: number } = {},
): SolveResult {
  initTables();
  let best: number[] | null = null;
  let bestLen = maxLength + 1;
  let totalNodes = 0;
  const consider = (moves: number[] | null, nodes: number): void => {
    totalNodes += nodes;
    if (moves && moves.length < bestLen) {
      best = moves;
      bestLen = moves.length;
    }
  };

  // As given.
  let r = solve(cube, { maxLength, nodes: nodesPerView });
  consider(r.moves, r.nodes);
  // Inverse: solve C^-1, invert the answer.
  const inv = cube.inverse();
  r = solve(inv, { maxLength, nodes: nodesPerView });
  consider(r.moves ? invertMoves(r.moves) : null, r.nodes);

  // Rotations: relabel the cube, solve, map the moves back.
  if (rotations > 0) {
    const rots = allRotations();
    for (let i = 1; i < rots.length && i <= rotations; i++) {
      const rot = rots[i];
      const rc = fromFacelets(rot.applyToFacelets(toFacelets(cube)));
      if (rc === null) continue;
      const rr = solve(rc, { maxLength, nodes: nodesPerView });
      consider(rr.moves ? rr.moves.map((m) => rot.mapBackMove(m)) : null, rr.nodes);
      if (bestLen <= 17) break; // near-optimal already; save the budget
    }
  }
  return { moves: best, nodes: totalNodes };
}
