import { doAiMove } from "./ai/engine";
import { BoardState, didColorLose } from "./classes/BoardState";
import { COMPUTER, EMPTY_VALUE, pieces } from "./consts";
import { stack } from "./stack";
import { store } from "./store/store";
import { defaultSetup, forEachCell } from "./utils";

function element<T extends HTMLElement = HTMLButtonElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(id);
  return node as T;
}

const board = element<HTMLElement>("board");
const ai = element<HTMLInputElement>("ai");
const depth = element<HTMLInputElement>("depth");
const undo = element("undo");
const redo = element("redo");
const turn = element<HTMLElement>("turn");
const level = element<HTMLOutputElement>("level");

const cells = Array.from({ length: 64 }, () =>
  board.appendChild(document.createElement("button")),
);
const square = (row: number, column: number) => cells[row * 8 + column];
let state = BoardState.deserialize(store.serialized);
let cancelAi: VoidFunction | undefined;
let noticeTimer: number;

function showTurn() {
  turn.textContent = state.turn === "red" ? "Red to move" : "Black to move";
}

function announce(text: string) {
  clearTimeout(noticeTimer);
  turn.textContent = text;
  noticeTimer = window.setTimeout(showTurn, 2500);
}

function play(next: BoardState) {
  if (didColorLose(next.grid, next.turn)) {
    reset();
    return announce(`${next.turn === "red" ? "Black" : "Red"} wins`);
  }
  save(next, true);
}

function save(next: BoardState, record = false) {
  state = next;
  const snapshot = state.serialize();
  if (record) stack.add(snapshot);
  store.serialized = snapshot;
  render();
}

function reset() {
  stack.resetStack();
  store.reset();
  state = BoardState.deserialize(defaultSetup);
  render();
}

function render() {
  cancelAi?.();
  const { grid, lastMove } = state;
  showTurn();
  undo.disabled = stack.isEmpty;
  redo.disabled = stack.isEnd;
  depth.disabled = !ai.checked;
  level.value = depth.value;
  forEachCell((row, column) => {
    const cell = square(row, column);
    const piece = grid[row][column];
    cell.className = (row + column) % 2 ? "playable" : "";
    cell.disabled = true;
    cell.onpointerenter = cell.onfocus = cell.onclick = null;
    cell.ariaLabel = `${pieces[piece]} ${"abcdefgh"[column]}${8 - row}`;
    if (piece === EMPTY_VALUE) cell.replaceChildren();
    else {
      const stone = cell.querySelector("img") ?? cell.appendChild(new Image());
      stone.src = `./${pieces[piece]}.webp`;
      stone.alt = "";
    }
  });
  if (lastMove) {
    const { startRow, startColumn, finalRow, finalColumn } = lastMove;
    square(startRow, startColumn).classList.add("origin");
    square(finalRow, finalColumn).classList.add("destination");
  }
  if (ai.checked && state.turn === COMPUTER) {
    cancelAi = doAiMove(state, play, depth.valueAsNumber);
    return;
  }
  for (const [start, choices] of state.getAllLegalMovesForColor()) {
    const from = square(start.row, start.column);
    from.disabled = false;
    function select() {
      for (const cell of cells) if (!cell.firstChild) cell.disabled = true;
      for (const choice of choices) {
        const { row, column } = choice.finalCell;
        const to = square(row, column);
        to.disabled = false;
        to.onclick = () => play(state.afterMove(start, choice));
      }
    }
    from.onpointerenter = from.onfocus = select;
    from.onclick = (e) => {
      select();
      if (!e.detail)
        board.querySelector<HTMLButtonElement>(":enabled:empty")?.focus();
    };
  }
}

// Pointer capture keeps the drag alive off the board. The piece ignores
// hit testing so the browser finds the square underneath it on release.
board.onpointerdown = (start) => {
  const from = start.target;
  if (!start.isPrimary || start.button !== 0) return;
  if (!(from instanceof HTMLButtonElement) || from.disabled) return;
  const stone = from.querySelector("img");
  if (!stone) return;
  from.setPointerCapture(start.pointerId);
  from.onpointermove = (e) => {
    stone.style.translate = `${e.clientX - start.clientX}px ${e.clientY - start.clientY}px`;
  };
  from.onpointerup = (e) => {
    const to = document.elementFromPoint(e.clientX, e.clientY);
    if (to instanceof HTMLButtonElement && to.matches("#board :empty"))
      to.click();
  };
  from.onlostpointercapture = () => {
    stone.style.translate = "";
    from.onpointermove = from.onpointerup = null;
  };
};

undo.onclick = () => save(BoardState.deserialize(stack.dec()));
redo.onclick = () => save(BoardState.deserialize(stack.inc()));
element("reset").onclick = reset;
element("share").onclick = async () => {
  try {
    await navigator.clipboard.writeText(store.share);
    announce("Link copied");
  } catch {
    announce("Copy failed");
  }
};
document.onkeydown = (e) => {
  if (e.target === depth) return;
  if (e.key === "ArrowLeft") undo.click();
  if (e.key === "ArrowRight") redo.click();
};
ai.onchange = depth.onchange = render;
depth.oninput = () => {
  level.value = depth.value;
};
render();
