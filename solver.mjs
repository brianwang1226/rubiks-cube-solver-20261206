// Herbert Kociemba's two-phase algorithm, implemented from scratch for this entry.
//
// Phase 1 drives a cube into the subgroup <U, D, R2, F2, L2, B2> (corners and
// edges oriented, slice edges in the slice). Phase 2 solves inside that
// subgroup. Both phases are iterative-deepening searches guided by pruning
// tables (exact distances on coordinate projections), so the first solution
// found at a given depth is the shortest the search can see there.
//
// Search policy (validated on the practice set): take the first solution of
// at most 22 moves, then keep searching for shorter ones within a fixed node
// budget (10M nodes per axis) at maxLength 21 on each of the three axes. The
// budget counts search nodes, never the clock, so two runs answer byte for
// byte the same.

import { Cube, TURNS, AXES, rotateFacelets, unrotateMoves } from './cube.mjs';

// ---------------------------------------------------------------- combinatorics

const binom = (n, k) => {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let s = 1;
  for (let i = 0; i < k; i++) { s = (s * (n - i)) / (i + 1); }
  return s;
};
const factorial = (n) => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};

// Index of a subset permutation: `pieces` (k of them) placed among `slots`
// positions, in some order. index = combination * k! + order, where the
// combination ranks which positions hold the pieces (combinatorial number
// system) and the order is the Lehmer code of the pieces in position order.
function subsetIndex(pieces, slots) {
  const k = pieces.length;
  const factK = factorial(k);
  const isTracked = new Uint8Array(slots);
  for (const p of pieces) isTracked[p] = 1;
  return {
    count: binom(slots, k) * factK,
    // Read the index of the pieces' arrangement on a cube's permutation array.
    get(perm) {
      let comb = 0, seen = 0;
      const order = [];
      for (let j = 0; j < slots; j++) {
        if (isTracked[perm[j]]) {
          comb += binom(j, seen + 1);
          order.push(perm[j]);
          seen++;
        }
      }
      // Lehmer code of `order` over the sorted piece list.
      let code = 0;
      const rest = pieces.slice();
      for (let i = 0; i < k; i++) {
        const at = rest.indexOf(order[i]);
        code = code * (k - i) + at;
        rest.splice(at, 1);
      }
      return comb * factK + code;
    },
    // Write an index into a permutation array (untracked slots become -1).
    set(perm, index) {
      const code = index % factK;
      let comb = (index / factK) | 0;
      // Decode the order from the Lehmer code.
      const rest = pieces.slice();
      const order = new Array(k);
      let c = code;
      for (let i = k - 1; i >= 0; i--) {
        const f = factorial(i);
        order[k - 1 - i] = rest.splice((c / f) | 0, 1)[0];
        c %= f;
      }
      // Decode the combination, placing pieces from the highest slot down.
      for (let j = 0; j < slots; j++) perm[j] = -1;
      let placed = k;
      let oi = k - 1;
      for (let j = slots - 1; j >= 0 && placed > 0; j--) {
        const take = binom(j, placed);
        if (comb >= take) {
          perm[j] = order[oi--];
          comb -= take;
          placed--;
        }
      }
      return perm;
    },
  };
}

// ---------------------------------------------------------------- coordinates

// Corner twist: base-3 number of co[0..6]; co[7] follows from the sum.
const twistCoord = {
  count: 2187,
  get(c) {
    let v = 0;
    for (let i = 0; i < 7; i++) v = 3 * v + c.co[i];
    return v;
  },
  set(c, v) {
    let parity = 0;
    for (let i = 6; i >= 0; i--) {
      c.co[i] = v % 3;
      parity += c.co[i];
      v = (v / 3) | 0;
    }
    c.co[7] = (3 - (parity % 3)) % 3;
    return c;
  },
};
// Edge flip: base-2 number of eo[0..10]; eo[11] follows from the parity.
const flipCoord = {
  count: 2048,
  get(c) {
    let v = 0;
    for (let i = 0; i < 11; i++) v = 2 * v + c.eo[i];
    return v;
  },
  set(c, v) {
    let parity = 0;
    for (let i = 10; i >= 0; i--) {
      c.eo[i] = v % 2;
      parity += c.eo[i];
      v = (v / 2) | 0;
    }
    c.eo[11] = (2 - (parity % 2)) % 2;
    return c;
  },
};

const frToBr = subsetIndex([8, 9, 10, 11], 12); // slice edges: 11880
const urfToDlf = subsetIndex([0, 1, 2, 3, 4, 5], 8); // corners: 20160
const urToUl = subsetIndex([0, 1, 2], 12); // edges: 1320
const ubToDf = subsetIndex([3, 4, 5], 12); // edges: 1320
const urToDf = subsetIndex([0, 1, 2, 3, 4, 5], 12); // edges: 665280 full, 20160 in phase 2

// Corner parity (even/odd permutation of the corners).
function cornerParity(c) {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (c.cp[j] > c.cp[i]) s++;
  return s % 2;
}

// ---------------------------------------------------------------- tables

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_SLICE24 = 24;
const N_URF = 20160, N_URDF = 20160, N_URUL = 1320, N_UBDF = 1320;

// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2 (move numbers).
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
// Parity flips when a quarter turn of R, F, L or B is used.
const PARITY_FLIP = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

const T = { ready: false };

// Apply one quarter-turn of `face` to raw cubie arrays, in place, tolerating
// -1 entries (untracked slots of a partial coordinate).
function applyQuarter(cp, co, ep, eo, face) {
  const t = TURNS[face];
  const ncp = new Array(8), nco = new Array(8), nep = new Array(12), neo = new Array(12);
  for (let to = 0; to < 8; to++) {
    const from = t.cp[to];
    ncp[to] = cp[from];
    nco[to] = cp[from] < 0 ? 0 : (co[from] + t.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = t.ep[to];
    nep[to] = ep[from];
    neo[to] = ep[from] < 0 ? 0 : (eo[from] + t.eo[to]) % 2;
  }
  for (let i = 0; i < 8; i++) { cp[i] = ncp[i]; co[i] = nco[i]; }
  for (let i = 0; i < 12; i++) { ep[i] = nep[i]; eo[i] = neo[i]; }
}

// A move table for one coordinate: table[index * 18 + move] = index after move.
function buildMoveTable(coord, size, useCorners) {
  const table = new Int32Array(size * 18);
  const c = new Cube();
  for (let i = 0; i < size; i++) {
    if (useCorners === 'twist') twistCoord.set(c, i);
    else if (useCorners === 'flip') flipCoord.set(c, i);
    else if (useCorners === 'frtobr') frToBr.set(c.ep, i);
    else if (useCorners === 'urf') urfToDlf.set(c.cp, i);
    else if (useCorners === 'urdf') urToDf.set(c.ep, i);
    else if (useCorners === 'urul') urToUl.set(c.ep, i);
    else if (useCorners === 'ubdf') ubToDf.set(c.ep, i);
    for (let face = 0; face < 6; face++) {
      for (let p = 0; p < 3; p++) {
        applyQuarter(c.cp, c.co, c.ep, c.eo, face);
        const v =
          useCorners === 'twist' ? twistCoord.get(c) :
          useCorners === 'flip' ? flipCoord.get(c) :
          useCorners === 'frtobr' ? frToBr.get(c.ep) :
          useCorners === 'urf' ? urfToDlf.get(c.cp) :
          useCorners === 'urdf' ? urToDf.get(c.ep) :
          useCorners === 'urul' ? urToUl.get(c.ep) :
          ubToDf.get(c.ep);
        table[i * 18 + face * 3 + p] = v;
      }
      applyQuarter(c.cp, c.co, c.ep, c.eo, face); // back to the start state
    }
  }
  return table;
}

// Breadth-first distances from `start` over a coordinate graph. `start` is
// the solved state's index: for the phase-1 tables the solved slice is 494
// (the slice edges sit in the slice), not 0.
function buildPruning(size, moves, next, start = 0) {
  const table = new Uint8Array(size).fill(255);
  table[start] = 0;
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  queue[tail++] = start;
  while (head < tail) {
    const cur = queue[head++];
    const d = table[cur] + 1;
    for (const m of moves) {
      const j = next(cur, m);
      if (table[j] === 255) {
        table[j] = d;
        queue[tail++] = j;
      }
    }
  }
  return table;
}

// Faces in try order; after a move of face `last`, the next face may not be
// `last` itself, and opposite faces come only in the order U-D, R-L, F-B
// (the two orders reach the same cube, so one of them is enough).
function allowedNext(moves) {
  return Array.from({ length: 7 }, (_, last) => {
    const out = [];
    for (const m of moves) {
      const face = (m / 3) | 0;
      if (last === 6 || (face !== last && face !== last - 3)) out.push(m);
    }
    return out;
  });
}

export function initTables() {
  if (T.ready) return;
  T.twist = buildMoveTable(twistCoord, N_TWIST, 'twist');
  T.flip = buildMoveTable(flipCoord, N_FLIP, 'flip');
  T.frToBr = buildMoveTable(frToBr, 11880, 'frtobr');
  T.urf = buildMoveTable(urfToDlf, N_URF, 'urf');
  T.urdf = buildMoveTable(urToDf, N_URDF, 'urdf');
  T.urul = buildMoveTable(urToUl, N_URUL, 'urul');
  T.ubdf = buildMoveTable(ubToDf, N_UBDF, 'ubdf');
  // Direct slice transitions (495 x 18), so phase 1 never divides by 24.
  T.slice = new Int16Array(N_SLICE * 18);
  for (let s = 0; s < N_SLICE; s++) {
    for (let m = 0; m < 18; m++) T.slice[s * 18 + m] = (T.frToBr[s * 24 * 18 + m] / 24) | 0;
  }
  // Merge: (URtoUL, UBtoDF) restricted to the phase-2 range -> URtoDF.
  T.merge = new Int32Array(336 * 336);
  const a = new Cube(), b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      urToUl.set(a.ep, x);
      ubToDf.set(b.ep, y);
      let ok = true;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) { ok = false; break; }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = ok ? urToDf.get(b.ep) : -1;
    }
  }
  const allMoves = Array.from({ length: 18 }, (_, m) => m);
  // Phase-1 pruning: max of (slice, twist) and (slice, flip) distances.
  // Solved slice is 494, so both BFS runs start there.
  T.sliceTwist = buildPruning(N_SLICE * N_TWIST, allMoves, (i, m) => {
    const slice = i % N_SLICE;
    const twist = (i / N_SLICE) | 0;
    return T.twist[twist * 18 + m] * N_SLICE + T.slice[slice * 18 + m];
  }, N_SLICE - 1);
  T.sliceFlip = buildPruning(N_SLICE * N_FLIP, allMoves, (i, m) => {
    const slice = i % N_SLICE;
    const flip = (i / N_SLICE) | 0;
    return T.flip[flip * 18 + m] * N_SLICE + T.slice[slice * 18 + m];
  }, N_SLICE - 1);
  // Phase-2 pruning: (slice perm, URFtoDLF, parity) and (slice perm, URtoDF,
  // parity). In phase 2 the slice edges sit in the slice, so with the
  // combination ranked from position 0 their combination is 494 and the
  // coordinate's low part (index % 24) is the slice permutation; the
  // transition below reads the move table at combination 494 and keeps the
  // permutation part.
  T.urfPrun = buildPruning(N_SLICE24 * N_URF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE24;
    const c = (i / 2 / N_SLICE24) | 0;
    return (T.urf[c * 18 + m] * N_SLICE24 + (T.frToBr[(494 * 24 + slice) * 18 + m] % 24)) * 2 + PARITY_FLIP[parity][m];
  });
  T.urdfPrun = buildPruning(N_SLICE24 * N_URDF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE24;
    const c = (i / 2 / N_SLICE24) | 0;
    return (T.urdf[c * 18 + m] * N_SLICE24 + (T.frToBr[(494 * 24 + slice) * 18 + m] % 24)) * 2 + PARITY_FLIP[parity][m];
  });
  T.next1 = allowedNext(allMoves);
  T.next2 = allowedNext(MOVES2);
  T.ready = true;
}

// ---------------------------------------------------------------- the search

// Solve one cube. Returns {moves} (a list of move numbers), or {moves: null}
// when nothing fits maxLength. `nodes` caps the search nodes; `first` stops
// at the first solution found. Node-counted, never clocked: deterministic.
export function solve(cube, { maxLength = 22, nodes = Infinity, first = false } = {}) {
  initTables();
  const flip0 = flipCoord.get(cube);
  const twist0 = twistCoord.get(cube);
  const frtobr0 = frToBr.get(cube.ep);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urf0 = urfToDlf.get(cube.cp);
  const urul0 = urToUl.get(cube.ep);
  const ubdf0 = ubToDf.get(cube.ep);

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (flip, twist, slice) =>
    Math.max(T.sliceFlip[N_SLICE * flip + slice], T.sliceTwist[N_SLICE * twist + slice]);
  // `frtobr` is the full slice-edge coordinate; in phase 2 its combination is
  // 494, so the slice permutation is its low part (index % 24).
  const dist2 = (urdf, urf, frtobr, parity) =>
    Math.max(
      T.urdfPrun[(N_SLICE24 * urdf + (frtobr % 24)) * 2 + parity],
      T.urfPrun[(N_SLICE24 * urf + (frtobr % 24)) * 2 + parity],
    );

  function phase2(depth, togo, urdf, urf, frtobr, parity, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return dist2(urdf, urf, frtobr, parity) === 0;
    if (dist2(urdf, urf, frtobr, parity) > togo) return false;
    const next = T.next2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.urdf[urdf * 18 + m], T.urf[urf * 18 + m], T.frToBr[frtobr * 18 + m], PARITY_FLIP[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    let urf = urf0, frtobr = frtobr0, parity = parity0;
    let urul = urul0, ubdf = ubdf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urf = T.urf[urf * 18 + m];
      frtobr = T.frToBr[frtobr * 18 + m];
      parity = PARITY_FLIP[parity][m];
      urul = T.urul[urul * 18 + m];
      ubdf = T.ubdf[ubdf * 18 + m];
    }
    const urdf = T.merge[urul * 336 + ubdf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urdf, urf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urdf, urf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !MOVES2.includes(path[depth - 1]))) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = T.next1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], T.slice[slice * 18 + m], (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}

// The entry's search policy. First a solution of at most 22 moves as the
// fallback, then the shortest solution within a 10M-node budget at maxLength
// 21 on each of the three axes (U/D, F/B, R/L as the phase-2 axis) — the axes
// search genuinely different trees, and the best of the three wins. Every
// rotated solution is replayed on the original cube before it is accepted.
// Node-counted, never clocked, so two runs answer byte for byte the same.
// A cube the search cannot answer (not possible for a cube reached by
// scrambling, but guarded anyway) answers with an empty move list rather
// than failing the whole set.
export function solveBest(cube) {
  const first = solve(cube, { maxLength: 22, first: true });
  if (!first.moves) return [];
  let best = first.moves;
  const facelets = cube.toFacelets();
  for (const axis of AXES) {
    const turned = Cube.fromFacelets(rotateFacelets(facelets, axis));
    if (turned === null) continue;
    const found = solve(turned, { maxLength: 21, nodes: 10000000 });
    if (!found.moves) continue;
    const back = unrotateMoves(found.moves, axis);
    if (back.length >= best.length) continue;
    if (!cube.clone().apply(back).isSolved()) continue;
    best = back;
  }
  return best;
}
