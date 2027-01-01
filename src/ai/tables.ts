import type { BoardState } from "../classes/BoardState";
import { EMPTY_VALUE, pieces } from "../consts";
import { Color } from "../types";
import { gridValToColor } from "../utils";
import { jumpers, stepTargets } from "./bitboards";

/** side bonus */
export const S = 1.5;
/** center bonus */
export const C = 2;
/** back row bonus - a little less than king bonus,
 * saw somewhere that offensive strategies are more successful shrug */
export const B = 4;
/** king bonus */
const K = 5;
/** regular */
export const R = 10;

export const KING = K + R;
const valueToScore = [R, KING, R, KING, 0] as const;

const stride = pieces.length;
// A 180-degree rotation maps square i to i ^ 31. Use a single positive
// value table from Red's perspective for both colors. Bit 0 selects the
// king value, so the same promotion operation works on these codes.
const redView = 0;
const blackView = 31 << 1;

// A bit in row i, column j means square j is reachable from square i.
// Use the same geometry as the source filters, in both directions, with
// every possible intermediate square occupied for the jump matrix.
function compileTables() {
  const steps: number[] = [];
  const jumps: number[] = [];
  const costs: number[] = [];
  // Four playable squares per row, seen by Red moving downward.
  // The opposing half keeps the side bonus only.
  const bonuses = [
    [B, B, B, B],
    [S, 0, 0, 0],
    [0, 0, 0, S],
    [S, C, C, 0],
    [0, 0, 0, S],
    [S, 0, 0, 0],
    [0, 0, 0, S],
    [0, 0, 0, 0],
  ] as const;

  for (let index = 0; index < 32; index++) {
    const bit = 1 << index;
    steps.push(stepTargets(bit, bit));
    jumps.push(jumpers(-1, -1, -1, bit));

    const extra = bonuses[index >> 2][index & 3];
    costs.push(2 * (R + extra), 2 * (KING + extra));
  }
  return { steps, jumps, costs };
}

// Vite embeds the numeric rows. Standalone TypeScript uses the same generator.
declare const __AI_TABLES__: ReturnType<typeof compileTables>;
export const rows =
  typeof __AI_TABLES__ === "undefined" ? compileTables() : __AI_TABLES__;
const costs = new Uint8Array(rows.costs);
export const tables = {
  blackView,
  redView,
  costs,
  steps: new Int32Array(rows.steps),
  jumps: new Int32Array(rows.jumps),
} as const;

// Squares outside the standard playing area have no positional bonuses.
const lightValues = valueToScore.map((n, i) =>
  gridValToColor[i] === Color.red ? 2 * n : -2 * n,
);

// Only the public grid evaluator and legacy light-square positions need
// the expanded signed weights, including a zero column for empty squares.
function gridWeights() {
  const result = new Int8Array(32 * stride);
  for (let index = 0; index < 32; index++) {
    for (let piece = 0; piece < EMPTY_VALUE; piece++) {
      const isRed = gridValToColor[piece] === Color.red;
      const value =
        costs[(index << 1) ^ (isRed ? redView : blackView) ^ (piece & 1)];
      result[index * stride + piece] = isRed ? value : 0 - value;
    }
  }
  return result;
}
let weights: Int8Array | undefined;

export function calculateScore({ grid, turn }: BoardState) {
  weights ??= gridWeights();
  const values = weights;
  let score = 0;
  let light = EMPTY_VALUE;
  // The four playable columns alternate between consecutive rows.
  for (let row = 0; row < 8; row += 2) {
    const a = grid[row];
    const b = grid[row + 1];
    // Only the empty value (4) has bit 2 set in the grid encoding.
    light &= a[0] & a[2] & a[4] & a[6] & b[1] & b[3] & b[5] & b[7];
    const base = row * 4 * stride;
    score +=
      values[base + a[1]] +
      values[base + stride + a[3]] +
      values[base + 2 * stride + a[5]] +
      values[base + 3 * stride + a[7]] +
      values[base + 4 * stride + b[0]] +
      values[base + 5 * stride + b[2]] +
      values[base + 6 * stride + b[4]] +
      values[base + 7 * stride + b[6]];
  }
  if (light !== EMPTY_VALUE) {
    for (let row = 0; row < 8; row++) {
      for (let col = row % 2; col < 8; col += 2) {
        score += lightValues[grid[row][col]];
      }
    }
  }
  return turn === Color.red ? score / 2 : (0 - score) / 2;
}
