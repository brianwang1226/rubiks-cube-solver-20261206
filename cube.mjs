// A 3x3x3 cube in cubie form, written for this entry.
//
// The facelet string is Kociemba's 54-letter order (faces U, R, F, D, L, B,
// nine facelets each, row by row as the face is seen from outside with U up
// for the side faces, F at the bottom of U's picture and F at the top of D's).
// A corner cubie is named by its three faces (URF, UFL, ...); an edge by its
// two (UR, UF, ...). Orientation follows the usual convention: a corner's
// orientation is which of its three facelets carries a U/D colour, an edge's
// is whether its two facelets sit the right way round.
//
// The six quarter-turns below were derived for this entry from the 3D geometry
// of the net (rotate the turning layer 90 degrees clockwise as seen from
// outside the face) and checked against 200 random move sequences.

export const FACES = 'URFDLB';

// Corner positions in order: URF UFL ULB UBR DFR DLF DBL DRB.
// Each triple lists the position's three facelet indices, U/D facelet first,
// then the other two in the cubie's name order.
export const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
export const CORNER_NAME = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];

// Edge positions in order: UR UF UL UB DR DF DL DB FR FL BL BR.
// Each pair lists the position's two facelet indices, in the name's order.
export const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
export const EDGE_NAME = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six face turns. Each turn is {cp, co, ep, eo}: applying it sends the
// cubie at position `from` to position `to`, twisting it by co[to] / eo[to].
// cp[to] is the position the cubie now at `to` came from.
export const TURNS = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

export class Cube {
  constructor(other) {
    this.cp = other ? other.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = other ? other.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = other ? other.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = other ? other.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  clone() {
    return new Cube(this);
  }

  // Apply a quarter-turn (face 0..5) the given number of times (1..3).
  turn(face, times = 1) {
    const t = TURNS[face];
    for (let k = 0; k < times; k++) {
      const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
      for (let to = 0; to < 8; to++) {
        const from = t.cp[to];
        cp[to] = this.cp[from];
        co[to] = (this.co[from] + t.co[to]) % 3;
      }
      for (let to = 0; to < 12; to++) {
        const from = t.ep[to];
        ep[to] = this.ep[from];
        eo[to] = (this.eo[from] + t.eo[to]) % 2;
      }
      this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
    }
    return this;
  }

  // Apply a list of move numbers (face * 3 + power, power 0 quarter, 1 half, 2 counter-quarter).
  apply(moves) {
    for (const m of moves) this.turn((m / 3) | 0, (m % 3) + 1);
    return this;
  }

  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) {
      for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_NAME[this.cp[i]][n];
    }
    for (let i = 0; i < 12; i++) {
      for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_NAME[this.ep[i]][n];
    }
    return out.join('');
  }

  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube();
    const seenC = new Set();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
      const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
      const j = CORNER_NAME.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j);
      c.cp[i] = j;
      c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELET[i][0]];
      const b = s[EDGE_FACELET[i][1]];
      let j = EDGE_NAME.findIndex((ec) => ec[0] === a && ec[1] === b);
      let o = 0;
      if (j < 0) {
        j = EDGE_NAME.findIndex((ec) => ec[0] === b && ec[1] === a);
        o = 1;
      }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j);
      c.ep[i] = j;
      c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// ---------------------------------------------------------------- whole-cube rotations
//
// A rotation is a permutation of the 54 facelet positions plus a relabelling
// of the letters by the same rotation (a letter names the face whose centre
// colour the facelet has, and the centres move with the cube). Rotating the
// string this way names the same physical cube in a turned frame, so a solver
// run on the rotated cube answers the original one once its moves are mapped
// back through the inverse face map. The three rotations below put each of
// the three opposite-face pairs (U/D, F/B, R/L) on the phase-2 axis in turn.
//
// Facelet centres in 3D: the face normal is +-2, the in-plane offsets -1..1.
function faceletCoords(face, r, c) {
  switch (face) {
    case 'U': return [c - 2, 2, r - 2];
    case 'D': return [c - 2, -2, 2 - r];
    case 'R': return [2, 2 - r, 2 - c];
    case 'L': return [-2, 2 - r, c - 2];
    case 'F': return [c - 2, 2 - r, 2];
    case 'B': return [2 - c, 2 - r, -2];
  }
}
const POSITION_OF = new Map();
for (let f = 0; f < 6; f++) {
  for (let n = 1; n <= 9; n++) {
    const r = ((n - 1) / 3 | 0) + 1, c = ((n - 1) % 3) + 1;
    POSITION_OF.set(faceletCoords(FACES[f], r, c).join(','), 9 * f + n - 1);
  }
}
function rotationOf(turn) {
  const perm = new Array(54);
  const faceMap = new Array(6).fill(-1);
  for (let f = 0; f < 6; f++) {
    for (let n = 1; n <= 9; n++) {
      const r = ((n - 1) / 3 | 0) + 1, c = ((n - 1) % 3) + 1;
      const [x, y, z] = faceletCoords(FACES[f], r, c);
      const [x2, y2, z2] = turn([x, y, z]);
      const np = POSITION_OF.get([x2, y2, z2].join(','));
      perm[9 * f + n - 1] = np;
      if (n === 5) faceMap[f] = (np / 9) | 0;
    }
  }
  return { perm, faceMap };
}
// Identity (U/D axis), +90 about the R-L axis (F/B axis), +90 about the F-B
// axis (R/L axis). Each is a proper rotation (determinant +1).
export const AXES = [
  rotationOf(([x, y, z]) => [x, y, z]),
  rotationOf(([x, y, z]) => [x, -z, y]),
  rotationOf(([x, y, z]) => [y, -x, z]),
];

// The facelet string of the cube turned by `axis`.
export function rotateFacelets(s, axis) {
  const relabel = (ch) => FACES[axis.faceMap[FACES.indexOf(ch)]];
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[axis.perm[i]] = relabel(s[i]);
  return out.join('');
}

// A move list found on the rotated cube, mapped back to the original frame.
export function unrotateMoves(moves, axis) {
  const inv = new Array(6);
  for (let f = 0; f < 6; f++) inv[axis.faceMap[f]] = f;
  return moves.map((m) => inv[(m / 3) | 0] * 3 + (m % 3));
}
