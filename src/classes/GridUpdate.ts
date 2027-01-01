import { EMPTY_VALUE } from "../consts";
import type { Cell, FinalCell } from "../types";

export function pieceAfterMove(piece: number, finalRow: number) {
  // The low bit distinguishes each color's king from its man.
  return finalRow === 0 || finalRow === 7 ? piece | 1 : piece;
}

export class GridUpdate {
  indices: Cell;
  value: number;

  constructor(row: number, column: number, value = EMPTY_VALUE) {
    this.indices = { row, column };
    this.value = value;
  }

  static updateFactory(
    final: FinalCell,
    finalVal: number,
    ...remove: GridUpdate[]
  ) {
    const { finalRow, finalColumn } = final;
    const piece = pieceAfterMove(finalVal, finalRow);
    return [new GridUpdate(finalRow, finalColumn, piece), ...remove];
  }
}

export type PotentialMove = {
  finalCell: Cell;
  updates: GridUpdate[];
};
