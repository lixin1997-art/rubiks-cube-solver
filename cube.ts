// Cube model for the 3x3x3 in cubie form, written from the geometry of the cube.
// Faces are U, R, F, D, L, B (indices 0..5). A move is face*3 + power where
// power 0 = clockwise quarter turn, 1 = half turn, 2 = counter-clockwise quarter
// turn, all as seen looking at the face. The half-turn metric counts each as one.

export const FACES = 'URFDLB';
export const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

export function parseMoves(text: string): number[] | null {
  const out: number[] = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// Corner slots URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB (0..7) and edge slots
// UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR (0..11).
// A corner's orientation is 0..2 measured against the U/D axis; an edge's is
// 0..1, also against U/D. The six basic quarter turns below are the standard
// cubie tables for those slots: each entry says which cubie moves into a slot
// and how its orientation changes.
export const BASIC: { cp: number[]; co: number[]; ep: number[]; eo: number[] }[] = [
  // U: top layer cycles URF->UFL->ULB->UBR; no orientation change.
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // R: URF->DFR->DRB->UBR cycle, with corner twists 2,1,2,1 and no edge flips.
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // F: URF->UFL->DLF->DFR cycle; corners twist 1,2,2,1; UF, FR, DF, FL flip.
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  // D: bottom layer cycles DFR->DLF->DBL->DRB; no orientation change.
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // L: UFL->ULB->DBL->DLF cycle; corners twist 1,2,2,1; no edge flips.
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // B: ULB->UBR->DRB->DBL cycle; corners twist 1,2,2,1; UB, BR, DB, BL flip.
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

export class Cube {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];

  constructor(o?: Cube) {
    this.cp = o ? o.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = o ? o.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = o ? o.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = o ? o.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  clone(): Cube {
    return new Cube(this);
  }

  private cornerMultiply(m: { cp: number[]; co: number[] }): void {
    const cp = new Array<number>(8);
    const co = new Array<number>(8);
    for (let to = 0; to < 8; to++) {
      const from = m.cp[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + m.co[to]) % 3;
    }
    this.cp = cp;
    this.co = co;
  }

  private edgeMultiply(m: { ep: number[]; eo: number[] }): void {
    const ep = new Array<number>(12);
    const eo = new Array<number>(12);
    for (let to = 0; to < 12; to++) {
      const from = m.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + m.eo[to]) % 2;
    }
    this.ep = ep;
    this.eo = eo;
  }

  /** Applies one basic quarter turn (or any cubie permutation) to the cube. */
  multiply(m: { cp: number[]; co: number[]; ep: number[]; eo: number[] }): Cube {
    this.cornerMultiply(m);
    this.edgeMultiply(m);
    return this;
  }

  /** Applies move number m (face*3 + power). */
  turn(m: number): Cube {
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) {
      this.cornerMultiply(face);
      this.edgeMultiply(face);
    }
    return this;
  }

  apply(moves: number[]): Cube {
    for (const m of moves) this.turn(m);
    return this;
  }

  isSolved(): boolean {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  /** The inverse cube: the state that undoes this one. */
  inverse(): Cube {
    const c = new Cube();
    for (let i = 0; i < 8; i++) {
      c.cp[this.cp[i]] = i;
      c.co[this.cp[i]] = (3 - this.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      c.ep[this.ep[i]] = i;
      c.eo[this.ep[i]] = this.eo[i];
    }
    return c;
  }
}

// ---------------------------------------------------------------- facelets
// Kociemba's 54-letter facelet string: faces in the order U, R, F, D, L, B,
// nine facelets each, read row by row as the face is seen from outside with U
// up for R, F, L and B, F at the bottom of U's picture and F at the top of D's.
// Each letter names the face whose centre colour the facelet has.

const f = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET: number[][] = [
  [f('U', 9), f('R', 1), f('F', 3)],
  [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)],
  [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)],
  [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)],
  [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET: number[][] = [
  [f('U', 6), f('R', 2)],
  [f('U', 8), f('F', 2)],
  [f('U', 4), f('L', 2)],
  [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)],
  [f('D', 2), f('F', 8)],
  [f('D', 4), f('L', 8)],
  [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)],
  [f('F', 4), f('L', 6)],
  [f('B', 6), f('L', 4)],
  [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export function toFacelets(c: Cube): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++)
    for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++)
    for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

export function fromFacelets(s: string): Cube | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = new Cube();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  return c;
}

// ---------------------------------------------------------------- rotations
// A whole-cube rotation, built from 3D coordinates. Each facelet of face f at
// row r, column c (as seen from outside, U up for the side faces) sits at:
//   U: (c-1, 1, r-1)   R: (1, 1-r, 1-c)   F: (c-1, 1-r, 1)
//   D: (c-1, -1, 1-r)  L: (-1, 1-r, c-1)  B: (1-c, 1-r, -1)
// with x toward R, y toward U, z toward F. A rotation is a signed permutation
// matrix; it sends each facelet to the facelet at the rotated position, and
// relabels its colour letter by the same face permutation. A move on the
// rotated cube maps back by relabelling its face with the inverse permutation.

const FACE_NORMAL: number[][] = [
  [0, 1, 0], // U
  [1, 0, 0], // R
  [0, 0, 1], // F
  [0, -1, 0], // D
  [-1, 0, 0], // L
  [0, 0, -1], // B
];

function faceletPos(face: number, r: number, c: number): number[] {
  switch (face) {
    case 0: return [c - 1, 1, r - 1];
    case 1: return [1, 1 - r, 1 - c];
    case 2: return [c - 1, 1 - r, 1];
    case 3: return [c - 1, -1, 1 - r];
    case 4: return [-1, 1 - r, c - 1];
    default: return [1 - c, 1 - r, -1];
  }
}

function rcOnFace(face: number, p: number[]): [number, number] {
  // Row/column of a 3D surface point on a given face. (A point on an edge or
  // a corner belongs to several faces geometrically, so the face is an input,
  // not something to infer from the point.)
  switch (face) {
    case 0: return [p[2] + 1, p[0] + 1];
    case 1: return [1 - p[1], 1 - p[2]];
    case 2: return [1 - p[1], p[0] + 1];
    case 3: return [1 - p[2], p[0] + 1];
    case 4: return [1 - p[1], p[2] + 1];
    default: return [1 - p[1], 1 - p[0]];
  }
}

type Mat = number[][]; // 3x3, rows are images of the basis vectors

function matMul(a: Mat, b: Mat): Mat {
  const out: Mat = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += a[i][k] * b[k][j];
      out[i][j] = s;
    }
  return out;
}

function matVec(m: Mat, v: number[]): number[] {
  return [m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2], m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2], m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]];
}

function matKey(m: Mat): string {
  return m.flat().join(',');
}

// Generators: Ry turns the cube 90 degrees clockwise seen from above
// (F->L, L->B, B->R, R->F); Rx rolls it forward (U->F, F->D, D->B, B->U).
const RY: Mat = [[0, 0, -1], [0, 1, 0], [1, 0, 0]];
const RX: Mat = [[1, 0, 0], [0, 0, -1], [0, 1, 0]];

export interface Rotation {
  /** faceMap[old face] = new face. */
  faceMap: number[];
  /** relabelled facelet string of a cube under this rotation. */
  applyToFacelets(s: string): string;
  /** a move on the rotated cube, mapped back to a move on the original cube. */
  mapBackMove(m: number): number;
}

function makeRotation(mat: Mat): Rotation {
  const faceMap = FACE_NORMAL.map((n) => {
    const r = matVec(mat, n);
    return FACE_NORMAL.findIndex((m) => m[0] === r[0] && m[1] === r[1] && m[2] === r[2]);
  });
  const invFace = new Array<number>(6);
  for (let i = 0; i < 6; i++) invFace[faceMap[i]] = i;
  return {
    faceMap,
    applyToFacelets(s: string): string {
      const out = new Array<string>(54);
      for (let face = 0; face < 6; face++)
        for (let r = 0; r < 3; r++)
          for (let c = 0; c < 3; c++) {
            const np = matVec(mat, faceletPos(face, r, c));
            const nf = faceMap[face];
            const [nr, nc] = rcOnFace(nf, np);
            out[9 * nf + 3 * nr + nc] = FACES[faceMap[FACES.indexOf(s[9 * face + 3 * r + c])]];
          }
      return out.join('');
    },
    mapBackMove(m: number): number {
      return invFace[(m / 3) | 0] * 3 + (m % 3);
    },
  };
}

/** All 24 rotations of the cube, identity first, each built from Rx and Ry. */
export function allRotations(): Rotation[] {
  const seen = new Map<string, Mat>();
  const queue: Mat[] = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
  seen.set(matKey(queue[0]), queue[0]);
  while (queue.length > 0) {
    const m = queue.shift()!;
    for (const g of [RX, RY]) {
      const n = matMul(g, m);
      const k = matKey(n);
      if (!seen.has(k)) {
        seen.set(k, n);
        queue.push(n);
      }
    }
  }
  return [...seen.values()].map(makeRotation);
}
