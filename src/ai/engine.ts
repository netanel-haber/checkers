import type { BoardState } from "../classes/BoardState";

import { cancelPendingWork, enqueue } from "./workers";

async function bestPosition(state: BoardState, depth: number) {
  const positions = state
    .getAllLegalMovesForColor()
    .flatMap(([start, choices]) =>
      choices.map((move) => state.afterMove(start, move)),
    );
  if (positions.length <= 1) return positions[0];

  const scores = await Promise.all(
    positions.map((position) => enqueue(position, depth)),
  );
  // Keep the original tie-break in favor of the last legal move.
  return positions[scores.lastIndexOf(Math.max(...scores))];
}

export const doAiMove = (
  state: BoardState,
  play: (next: BoardState) => void,
  depth: number,
): VoidFunction => {
  let cancelled = false;
  let timer = setTimeout(async () => {
    const start = performance.now();
    try {
      const next = await bestPosition(state, depth);
      if (cancelled || !next) return;
      timer = setTimeout(
        play,
        Math.max(200 - (performance.now() - start), 0),
        next,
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
