import { Color, type SerializedState } from "../types";
import { defaultSetup } from "../utils";

const STATE = "state";
const GRID = "grid";
const TURN = "turn";
const FLAGGED_CELL = "flaggedCell";
const { pathname, href } = window.location;

const fromLocalStorage = () => {
  try {
    const item = localStorage.getItem(STATE);
    if (!item) {
      throw new Error("State Not Found");
    }
    return JSON.parse(item);
  } catch {}
};
const fromParams = (): SerializedState | undefined => {
  const urlParams = new URLSearchParams(window.location.search);
  const grid = urlParams.get(GRID);
  if (!grid) return undefined;
  const turn = urlParams.get(TURN);
  const flag = urlParams.get(FLAGGED_CELL);
  return {
    grid,
    turn: turn === Color.red ? Color.red : Color.black,
    flaggedCell:
      flag && /^[0-7],[0-7]$/.test(flag)
        ? { row: Number(flag[0]), column: Number(flag[2]) }
        : undefined,
  };
};

const fetch = (): SerializedState =>
  (window.location.search ? fromParams() : fromLocalStorage()) || defaultSetup;

function queryFor({ grid, turn, flaggedCell }: SerializedState) {
  const params = new URLSearchParams({ [GRID]: grid, [TURN]: turn });
  if (flaggedCell) {
    params.set(FLAGGED_CELL, `${flaggedCell.row},${flaggedCell.column}`);
  }
  return params.toString();
}

const persist = (state: SerializedState) => {
  history.pushState(null, "", `${pathname}?${queryFor(state)}`);
  localStorage.setItem(STATE, JSON.stringify(state));
};
const reset = () => {
  history.pushState(null, "", pathname);
  localStorage.removeItem(STATE);
};

function compileSharingUrl() {
  return `${href.split("?")[0]}?${queryFor(fetch())}`;
}

export const storageBackend = { fetch, persist, reset, compileSharingUrl };
