import { BoardState } from "../classes/BoardState";

import { bestScore } from "./bestScore";
import type { FinishedWork, InitWork } from "./workers";

self.addEventListener("message", ({ data }: { data: InitWork }) => {
  const score = bestScore(new BoardState(data.state), data.depth);
  const final: FinishedWork = { id: data.id, score };
  postMessage(final);
});
