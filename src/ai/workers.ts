import type { BoardState } from "../classes/BoardState";

import SearchWorker from "./worker?worker";

const WORKERS = (window.navigator.hardwareConcurrency || 1) + 2;
const pool: Worker[] = [];
const pending = new Map<
  number,
  { resolve: (score: number) => void; reject: (error: Error) => void }
>();
let nextId = 0;

function createWorker() {
  const worker = new SearchWorker();
  worker.onmessage = ({ data: { id, score } }: MessageEvent<FinishedWork>) => {
    pending.get(id)?.resolve(score);
    pending.delete(id);
  };
  worker.onerror = (event) => cancelPendingWork(new Error(event.message));
  return worker;
}

// The pool serves a single computer turn. A running search is synchronous
// inside its worker, so terminating it also frees the pool for the next turn.
export function cancelPendingWork(error = new Error("Search cancelled")) {
  if (!pending.size) return;
  for (const worker of pool) worker?.terminate();
  pool.length = 0;
  for (const job of pending.values()) job.reject(error);
  pending.clear();
}

export type FinishedWork = {
  id: number;
  score: number;
};

export type InitWork = {
  id: number;
  depth: number;
  state: Pick<BoardState, "grid" | "turn" | "flaggedCell">;
};

export const enqueue = (state: BoardState, depth: number): Promise<number> =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    const slot = id % WORKERS;
    pool[slot] ??= createWorker();
    const initWork: InitWork = { id, state, depth };
    pool[slot].postMessage(initWork);
    pending.set(id, { resolve, reject });
  });
