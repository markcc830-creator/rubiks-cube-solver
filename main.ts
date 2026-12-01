// Rubik's Cube solver entry for make.fun (rubiks-cube-solver-01-run-20261129).
//
// Strategy: Herbert Kociemba's two-phase algorithm, run on three choices of the
// UD axis (the subgroup <U,D,R2,F2,L2,B2> depends on which pair of opposite
// faces is "UD"), with fixed node budgets per pass. The best valid solution
// found for each cube is written out. Deterministic: every search is bounded
// by a node count, never by the clock, so two runs write identical bytes.
// No network, no files outside /bot, /input, /output, /tmp, no clock reads.
//
// The two-phase core (cube.mjs, twophase.mjs) is make.fun's house baseline
// two-phase 1.0.0, derived from cubejs 1.3.2 (MIT; see NOTICE). The
// orchestration here -- the whole-cube rotations that change the UD axis,
// the multi-pass node-budget schedule, and the replay verification -- is
// original to this entry.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';

const FACES = 'URFDLB';
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---------------------------------------------------------------- whole-cube rotations
// A facelet is (position, normal). Rotating the cube rotates both; the
// rotated cube's facelet string is then colour-renamed so its centres match
// the standard convention (centre of face f is letter f). A solution of the
// rotated cube pulls back to a solution of the original by the inverse face
// map (verified by replay below).
const AXES = {
  U: { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  D: { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  F: { n: [0, 0, 1], u: [1, 0, 0], v: [0, -1, 0] },
  B: { n: [0, 0, -1], u: [-1, 0, 0], v: [0, -1, 0] },
  R: { n: [1, 0, 0], u: [0, 0, -1], v: [0, -1, 0] },
  L: { n: [-1, 0, 0], u: [0, 0, 1], v: [0, -1, 0] },
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
function faceOfNormal(n) {
  for (const f of FACES) if (dot(AXES[f].n, n) === 1) return f;
  throw new Error('bad normal');
}
function rotateFacelets(str, rot) {
  const out = new Array(54);
  for (let fi = 0; fi < 6; fi++) {
    const f = FACES[fi];
    const ax = AXES[f];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const pos = add3(add3(ax.n, scale3(ax.u, c - 1)), scale3(ax.v, r - 1));
        const pos2 = rot(pos);
        const n2 = rot(ax.n);
        const f2 = faceOfNormal(n2);
        const ax2 = AXES[f2];
        const c2 = 1 + dot(pos2, ax2.u);
        const r2 = 1 + dot(pos2, ax2.v);
        out[9 * FACES.indexOf(f2) + r2 * 3 + c2] = str[9 * fi + r * 3 + c];
      }
    }
  }
  return out.join('');
}
function faceMap(rot) {
  const map = {};
  for (const f of FACES) map[f] = faceOfNormal(rot(AXES[f].n));
  return map;
}
// The three UD axes: identity (U/D), x90 (R/L as UD), z90 (F/B as UD).
const ROTS = [
  { name: 'ud', rot: ([x, y, z]) => [x, y, z] },
  { name: 'rl', rot: ([x, y, z]) => [x, -z, y] },
  { name: 'fb', rot: ([x, y, z]) => [y, -x, z] },
];
function rotatedCubeString(str, entry) {
  const fm = faceMap(entry.rot);
  const r = rotateFacelets(str, entry.rot);
  return [...r].map((ch) => fm[ch]).join('');
}
function pullbackMoves(moves, entry) {
  const fm = faceMap(entry.rot);
  const inv = {};
  for (const k in fm) inv[fm[k]] = k;
  return moves.map((m) => {
    const nm = moveName(m);
    return inv[nm[0]] + nm.slice(1);
  });
}
function tokensToNumbers(tokens) {
  return tokens.map((tok) => {
    const f = FACES.indexOf(tok[0]);
    return f * 3 + (tok.length === 1 ? 0 : tok[1] === '2' ? 1 : 2);
  });
}

// ---------------------------------------------------------------- search
initTables();
for (const id of readdirSync(I).sort()) {
  const text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(text);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  let best = null;
  let bestLen = Infinity;
  const consider = (tokens) => {
    if (!tokens || tokens.length >= bestLen) return;
    const check = Cube.fromFacelets(text);
    check.apply(tokensToNumbers(tokens));
    if (check.isSolved()) {
      best = tokens;
      bestLen = tokens.length;
    }
  };
  // Pass A: find a solution of at most 21 moves on every axis.
  for (const entry of ROTS) {
    const rc = Cube.fromFacelets(rotatedCubeString(text, entry));
    const res = solve(rc, { maxLength: 21, nodes: 1000000, first: false });
    if (res.moves) consider(pullbackMoves(res.moves, entry));
  }
  // Pass B: one long pass per axis trying to beat the current best. A single
  // call (rather than several short ones) matters: solve() enumerates
  // phase-1 solutions from scratch each call, so splitting the budget
  // re-enumerates the same ground. Only cubes still at 18+ moves get it;
  // short solutions are already near par.
  if (bestLen > 17) {
    for (const entry of ROTS) {
      const rc = Cube.fromFacelets(rotatedCubeString(text, entry));
      const res = solve(rc, { maxLength: bestLen - 1, nodes: 12000000, first: false });
      if (res.moves) consider(pullbackMoves(res.moves, entry));
    }
  }
  // Safety fallback: the baseline's first solution (at most 22 moves).
  if (best === null) {
    const res = solve(cube, { maxLength: 22, nodes: 5000000, first: true });
    if (res.moves) consider(res.moves.map(moveName));
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (best === null ? [] : best).join(' ') + '\n');
}
