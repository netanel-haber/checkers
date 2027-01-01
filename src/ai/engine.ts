import type { BoardState } from "../classes/BoardState";
import { COMPUTER } from "../consts";
import type { Move, StateControllers } from "../types";

import { cancelPendingWork, enqueue } from "./workers";

async function bestMove(
  state: BoardState,
  depth: number,
): Promise<Move | undefined> {
  const moves = state.getAllLegalMovesForColor();
  const positions = moves.flatMap(([start, choices]) =>
    choices.map((move) => state.afterMove(start, move)),
  );
  if (positions.length <= 1) return positions[0]?.lastMove;

  const candidates = await Promise.all(
    positions.map(async (position) => ({
      move: position.lastMove,
      score: await enqueue(position, depth),
    })),
  );
  return candidates.reduce((best, next) =>
    next.score >= best.score ? next : best,
  ).move;
}

export const doAiMove = (
  state: BoardState,
  handleMove: StateControllers["handleMove"],
  depth: number,
): VoidFunction | undefined => {
  if (state.turn !== COMPUTER) return undefined;
  let cancelled = false;
  let timer = setTimeout(async () => {
    const start = performance.now();
    try {
      const move = await bestMove(state, depth);
      if (cancelled || !move) return;
      const { finalRow, finalColumn, startRow, startColumn } = move;
      timer = setTimeout(
        () => {
          if (!cancelled)
            handleMove(finalRow, finalColumn, startRow, startColumn);
        },
        Math.max(200 - (performance.now() - start), 0),
      );
    } catch (error) {
      if (!cancelled) console.error(error);
    }
  }, 50);
  return () => {
    cancelled = true;
    clearTimeout(timer);
    cancelPendingWork();
  };
};
