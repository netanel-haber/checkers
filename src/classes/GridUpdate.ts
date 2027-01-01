import { EMPTY_VALUE, pieces } from "../consts";
import type { Cell, FinalCell } from "../types";
import { gridValToColor } from "../utils";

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
    const piece =
      finalRow === 0 || finalRow === 7
        ? pieces.indexOf(`${gridValToColor[finalVal]}-king`)
        : finalVal;
    return [new GridUpdate(finalRow, finalColumn, piece), ...remove];
  }
}

export type PotentialMove = {
  finalCell: Cell;
  updates: GridUpdate[];
};
