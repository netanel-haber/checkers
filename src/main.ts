import { doAiMove } from "./ai/engine";
import { BoardState, didColorLose } from "./classes/BoardState";
import { GridUpdate } from "./classes/GridUpdate";
import { COMPUTER, EMPTY_VALUE } from "./consts";
import { dom, values } from "./dom/dom";
import { toast } from "./dom/toast";
import { stack } from "./stack";
import { store } from "./store/store";
import type { Cell, SerializedState } from "./types";
import { defaultSetup } from "./utils";

let state = BoardState.deserialize(store.serialized);
let cancelAiMove: VoidFunction | undefined;

function refreshGame() {
  cancelAiMove?.();
  updateUI(state);
  cancelAiMove = values.ai
    ? doAiMove(state, handleMove, values.depth)
    : undefined;
}

function handleMove(
  finalRow: number,
  finalColumn: number,
  startRow: number,
  startColumn: number,
): void {
  const next = state.tryMove({ finalRow, finalColumn, startRow, startColumn });
  if (!next) {
    updateUI(state);
    return;
  }

  if (didColorLose(next.grid, next.turn)) {
    toast(`${next.turn} lost! :(`, 5000);
    resetGame();
    return;
  }
  state = next;
  const serialized = state.serialize();
  store.serialized = serialized;
  stack.add(serialized);
  refreshGame();
}

function restore(serialized: SerializedState) {
  state = BoardState.deserialize(serialized);
  store.serialized = state.serialize();
  refreshGame();
}

function resetGame() {
  stack.resetStack();
  store.reset();
  state = BoardState.deserialize(defaultSetup);
  refreshGame();
}

function updateUI(state: BoardState, legalTargets: Cell[] = []) {
  dom.updateDOM({ state, legalTargets });
}

// MAIN:
dom.registerDrag({
  handleMove: (...coords) => {
    if (values.ai && state.turn === COMPUTER) return updateUI(state);
    handleMove(...coords);
  },
  updateUI: (startRow: number, startColumn: number) => {
    updateUI(
      state.updatedGrid([new GridUpdate(startRow, startColumn, EMPTY_VALUE)]),
      state.getLegalTargets(startRow, startColumn),
    );
  },
});
dom.registerShare(() => {
  navigator.clipboard
    .writeText(store.share)
    .then(() => {
      toast("URL with game-state copied to clipboard! 🎆🎆🎆");
    })
    .catch(console.error);
});
dom.registerReset(resetGame);
dom.registerHover((row: number, column: number) =>
  updateUI(state, state.getLegalTargets(row, column)),
);
dom.registerUndo(
  () => restore(stack.dec()),
  () => restore(stack.inc()),
);
dom.registerAi(refreshGame);
refreshGame();
