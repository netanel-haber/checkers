export enum Color {
  black = "black",
  red = "red",
}

export type Cell = {
  row: number;
  column: number;
};

export type FinalCell = {
  finalRow: number;
  finalColumn: number;
};

export type StartCell = {
  startRow: number;
  startColumn: number;
};

export type Grid = number[][];

export type SerializedState = { grid: string; turn: Color; flaggedCell?: Cell };

export type Move = StartCell & FinalCell;
