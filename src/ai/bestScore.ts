import type { BoardState } from "../classes/BoardState";
import { COMPUTER } from "../consts";
import { Color } from "../types";
import { forEachCell, gridValToColor } from "../utils";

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

const bonuses = [
  [0, B, 0, B, 0, B, 0, B],
  [S, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, S],
  [S, 0, C, 0, C, 0, 0, 0],
  [0, 0, 0, C, 0, C, 0, S],
  [S, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, S],
  [B, 0, B, 0, B, 0, B, 0],
] as const;

const calculateBonus = (
  r: number,
  c: number,
  color: Color,
  turn: Color,
): number => {
  const potentialBonus = bonuses[r][c];
  /** Laziest way to do this. TODO: assert so this doesn't happen. */
  if (potentialBonus === S)
    return turn === color ? potentialBonus : -potentialBonus;
  if (r <= 3 && color === Color.red)
    return turn === Color.red ? potentialBonus : -potentialBonus;
  if (r >= 4 && color === Color.black)
    return turn === Color.black ? potentialBonus : -potentialBonus;
  return 0;
};

export const calculateScore = ({ grid, turn }: BoardState) => {
  let score = 0;
  forEachCell((r, c) => {
    const cell = grid[r][c];
    const color = gridValToColor[cell];
    if (!color) return;
    const value = valueToScore[cell];
    const bonus = calculateBonus(r, c, color, turn);
    score += (color === turn ? value : -value) + bonus;
  });
  return score;
};

// A win outweighs any board evaluation. Prefer winning in fewer turns.
const WIN = 10_000;

export function bestScore(
  state: BoardState,
  depth: number,
  alpha = -Infinity,
  beta = Infinity,
): number {
  const maximizing = state.turn === COMPUTER;
  const moves = state.getAllLegalMovesForColor();
  if (!moves.length) return maximizing ? -WIN - depth : WIN + depth;
  if (depth <= 0 && !state.flaggedCell) {
    const score = calculateScore(state);
    return maximizing ? score : -score;
  }

  // Count a turn on its first move and always finish the capture sequence.
  const nextDepth = state.flaggedCell ? depth : depth - 1;
  let best = maximizing ? -Infinity : Infinity;
  for (const [start, choices] of moves) {
    for (const move of choices) {
      const score = bestScore(
        state.afterMove(start, move),
        nextDepth,
        alpha,
        beta,
      );
      if (maximizing) {
        best = Math.max(best, score);
        alpha = Math.max(alpha, best);
      } else {
        best = Math.min(best, score);
        beta = Math.min(beta, best);
      }
      if (alpha >= beta) return best;
    }
  }
  return best;
}
