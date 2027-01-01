import type { BoardState } from "../classes/BoardState";
import { pieceAfterMove } from "../classes/GridUpdate";
import { COMPUTER, EMPTY_VALUE } from "../consts";
import { Color } from "../types";
import { gridValToColor } from "../utils";
import { column, jumpers, movers, square, stepTargets } from "./bitboards";
import { type PositionCache, startCache } from "./PositionCache";
import { calculateScore, tables } from "./tables";

export { B, C, calculateScore, KING, R, S } from "./tables";

const WIN = 10_000;
// The search, bounds and cache all use integer half-points. Keep the
// initial bounds outside the terminal scores for all supported depths.
const MATE = 2 * WIN;
const LIMIT = 32_767;
const { blackView, redView, costs, jumps, steps } = tables;
// The UI searches up to nine turns. Remember a quiet cutoff at each depth
// as a fallback when there is no hint for this particular layout.
const cutoffSources = new Int32Array(10);

function frontSource(sources: number, isRed: boolean) {
  return isRed ? 1 << (31 - Math.clz32(sources)) : sources & -sources;
}

// Only the bits above the source are forward for Red, and only the
// bits below it for Black. Kings can use the entire matrix row.
function forward(from: number, piece: number) {
  return piece & 1 ? -1 : piece === redView ? -from : from - 1;
}

// A diagonal jump has exactly one intermediate square. It's the
// intersection of the step matrix rows for the two endpoints.
function scoreJump(
  table: PositionCache | undefined,
  own: number,
  enemy: number,
  kings: number,
  isRed: boolean,
  from: number,
  to: number,
  captured: number,
  piece: number,
  score: number,
  depth: number,
  alpha: number,
  beta: number,
): number {
  const opponent = isRed ? blackView : redView;
  // The mover's original value was already removed. Only account for
  // its final landing, even when a chain passes through a crown row.
  for (;;) {
    const target = 1 << to;
    piece = pieceAfterMove(piece, to >> 2);
    const over = 31 - Math.clz32(captured);
    score += costs[(over << 1) ^ opponent ^ (kings & captured ? 1 : 0)];
    own ^= from | target;
    enemy ^= captured;
    kings = (kings & ~(from | captured)) | (piece & 1 ? target : 0);
    const adjacent = steps[to] & enemy;
    const empty = ~(own | enemy);
    // Reverse the direction to find landing squares that can jump
    // back to the mover. Inline single jumps until the next branch.
    const next = adjacent
      ? jumpers(
          piece === redView ? 0 : empty,
          piece === blackView ? 0 : empty,
          enemy,
          target,
        )
      : 0;
    if (!next)
      return (
        0 -
        search(
          table,
          enemy,
          own,
          kings,
          !isRed,
          0,
          0 - score - costs[(to << 1) ^ piece],
          depth,
          0 - beta,
          0 - alpha,
        )
      );
    if (next & (next - 1))
      return search(
        table,
        own,
        enemy,
        kings,
        isRed,
        target,
        score + costs[(to << 1) ^ piece],
        depth,
        alpha,
        beta,
      );
    from = target;
    to = 31 - Math.clz32(next);
    captured = adjacent & steps[to];
  }
}

// On the last turn, a non-capture changes only the moving piece's score
// and the empty squares. Check for a win without entering another node.
function quietLeaf(
  own: number,
  enemy: number,
  kings: number,
  isRed: boolean,
  sources: number,
  score: number,
  beta: number,
): number {
  const empty = ~(own | enemy);
  const enemyDown = isRed ? enemy & kings : enemy;
  const enemyUp = isRed ? enemy : enemy & kings;
  // No opponent moves or disappears during a quiet move. Only the
  // empty squares change, so share the target mask across all choices.
  const exits = stepTargets(enemyDown, enemyUp);
  let best = -LIMIT;
  while (sources) {
    const from = frontSource(sources, isRed);
    sources ^= from;
    const piece = (isRed ? redView : blackView) + (kings & from ? 1 : 0);

    const source = 31 - Math.clz32(from);
    const base = score - costs[(source << 1) ^ piece];
    let choices = steps[source] & empty & forward(from, piece);
    while (choices) {
      const to = 31 - Math.clz32(choices);
      const target = 1 << to;
      choices ^= target;
      const landed = pieceAfterMove(piece, to >> 2);
      const nextEmpty = empty ^ from ^ target;
      if (
        !(exits & nextEmpty) &&
        !jumpers(enemyDown, enemyUp, own ^ from ^ target, nextEmpty)
      )
        return MATE;
      const value = base + costs[(to << 1) ^ landed];
      if (value >= beta) return value;
      if (value > best) best = value;
    }
  }
  return best;
}

// Negamax flips the window and score only when the turn changes.
// Subtract from zero so a drawn position stays integer zero, even in JS.
function search(
  table: PositionCache | undefined,
  own: number,
  enemy: number,
  kings: number,
  isRed: boolean,
  forced: number,
  score: number,
  depth: number,
  alpha: number,
  beta: number,
): number {
  const empty = ~(own | enemy);
  const down = isRed ? own : own & kings;
  const up = isRed ? own & kings : own;
  const loss = -MATE - 2 * depth;
  if (depth <= 0 && !forced) {
    if (!(movers(down, up, empty) || jumpers(down, up, enemy, empty)))
      return loss;
    return score;
  }
  const captures = jumpers(down, up, enemy, empty);
  let sources = forced
    ? captures & forced
    : captures || movers(down, up, empty);
  if (!sources) return loss;
  if (depth === 1 && !captures)
    return quietLeaf(own, enemy, kings, isRed, sources, score, beta);

  // Only cache turns with multiple movable pieces. A forced continuation
  // has at most one source bit, so the address never needs a forced square.
  const low = alpha;
  let address = -1;
  let preferred = 0;
  if (table && depth >= 2 && sources & (sources - 1)) {
    address = table.address(own, enemy, kings, depth);
    if (address >= 0) {
      const cached = table.read(address, alpha, beta);
      if (cached !== undefined) return cached;
      preferred = table.preferredSource(address) & sources;
    }
  }

  if (!preferred) preferred = cutoffSources[depth] & sources;
  const matrix = captures ? jumps : steps;
  const nextDepth = forced ? depth : depth - 1;
  let best = -LIMIT;
  let bestSource = 0;
  moves: while (sources) {
    const from = preferred || frontSource(sources, isRed);
    preferred = 0;
    sources ^= from;
    const piece = (isRed ? redView : blackView) + (kings & from ? 1 : 0);

    const source = 31 - Math.clz32(from);
    let choices = matrix[source] & empty & forward(from, piece);
    const base = score - costs[(source << 1) ^ piece];
    while (choices) {
      const to = 31 - Math.clz32(choices);
      const target = 1 << to;
      choices ^= target;
      let result: number;
      if (captures) {
        const captured = steps[source] & steps[to] & enemy;
        if (!captured) continue;
        result = scoreJump(
          table,
          own,
          enemy,
          kings,
          isRed,
          from,
          to,
          captured,
          piece,
          base,
          nextDepth,
          alpha,
          beta,
        );
      } else {
        const landed = pieceAfterMove(piece, to >> 2);
        result =
          0 -
          search(
            table,
            enemy,
            own ^ from ^ target,
            (kings & ~from) | (landed & 1 ? target : 0),
            !isRed,
            0,
            0 - base - costs[(to << 1) ^ landed],
            nextDepth,
            0 - beta,
            0 - alpha,
          );
      }
      if (result > best) {
        best = result;
        bestSource = from;
        if (best > alpha) alpha = best;
      }
      if (alpha >= beta) {
        if (!captures) cutoffSources[depth] = from;
        break moves;
      }
    }
  }
  if (table && address >= 0) table.write(address, best, low, beta, bestSource);
  return best;
}

export function bestScore(
  state: BoardState,
  depth: number,
  alpha = -Infinity,
  beta = Infinity,
) {
  const { grid, turn, flaggedCell } = state;
  const isRed = turn === Color.red;
  let own = 0,
    enemy = 0,
    kings = 0,
    score = 0;
  for (let index = 0; index < 32; index++) {
    const row = grid[index >> 2];
    const col = column(index);
    if (row[col ^ 1] !== EMPTY_VALUE)
      return searchGrid(state, depth, alpha, beta);
    const piece = row[col];
    if (piece === EMPTY_VALUE) continue;
    const bit = 1 << index;
    const color = gridValToColor[piece];
    const view = color === Color.red ? redView : blackView;
    const value = costs[(index << 1) ^ view ^ (piece & 1)];
    if (color === turn) {
      own |= bit;
      score += value;
    } else {
      enemy |= bit;
      score -= value;
    }
    if (piece & 1) kings |= bit;
  }
  // Translate the computer-relative window into the mover's half-points.
  const maximizing = turn === COMPUTER;
  const low = maximizing ? 2 * alpha : -2 * beta;
  const high = maximizing ? 2 * beta : -2 * alpha;
  alpha = low === -Infinity ? -LIMIT : low;
  beta = high === Infinity ? LIMIT : high;
  const forced = flaggedCell
    ? 1 << square(flaggedCell.row, flaggedCell.column)
    : 0;
  // With at most one piece each, no descendant can be cached. When
  // just one side has multiple pieces, keep the cache but skip re-searches.
  const multipleOwn = (own & (own - 1)) !== 0;
  const multipleEnemy = (enemy & (enemy - 1)) !== 0;
  const table = multipleOwn || multipleEnemy ? startCache(depth) : undefined;
  cutoffSources.fill(0);
  if (
    table &&
    multipleOwn &&
    multipleEnemy &&
    !forced &&
    alpha === -LIMIT &&
    beta === LIMIT
  ) {
    // MTD(f): each probe proves an upper or lower bound. Scores come in
    // half-points, so no score lies strictly inside this window. Reuse
    // the same cache and move hints until the bounds meet.
    let guess = score;
    for (let probe = 0; probe < 8; probe++) {
      const edge = Math.max(guess, alpha + 1);
      guess = search(
        table,
        own,
        enemy,
        kings,
        isRed,
        0,
        score,
        depth,
        edge - 1,
        edge,
      );
      if (guess < edge) beta = guess;
      else alpha = guess;
      if (alpha >= beta) return (maximizing ? guess : 0 - guess) / 2;
    }
    // A poor initial guess can take many probes. Finish the remaining
    // interval with a regular search at the same depth.
  }
  const result = search(
    table,
    own,
    enemy,
    kings,
    isRed,
    forced,
    score,
    depth,
    alpha,
    beta,
  );
  return (maximizing ? result : 0 - result) / 2;
}

// Old shared links can describe arbitrary grids. If a piece occupies a light
// square, the 32-square encoding would lose it, so keep the full board rules.
function searchGrid(
  state: BoardState,
  depth: number,
  alpha: number,
  beta: number,
): number {
  const maximizing = state.turn === COMPUTER;
  const moves = state.getAllLegalMovesForColor();
  if (!moves.length) return maximizing ? -WIN - depth : WIN + depth;
  if (depth <= 0 && !state.flaggedCell) {
    const score = calculateScore(state);
    return maximizing ? score : 0 - score;
  }
  const nextDepth = state.flaggedCell ? depth : depth - 1;
  let best = maximizing ? -Infinity : Infinity;
  for (const [start, choices] of moves) {
    for (const move of choices) {
      const score = searchGrid(
        state.afterMove(start, move),
        nextDepth,
        alpha,
        beta,
      );
      best = maximizing ? Math.max(best, score) : Math.min(best, score);
      if (maximizing) alpha = Math.max(alpha, best);
      else beta = Math.min(beta, best);
      if (alpha >= beta) return best;
    }
  }
  return best;
}
