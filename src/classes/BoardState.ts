import { EMPTY_VALUE, eatingDys, movingDys } from "../consts";
import type { Cell, Color, Grid, Move, SerializedState } from "../types";
import {
  computeGridFromString,
  forEachCell,
  gridValToColor,
  oppositeColor,
} from "../utils";
import { GridUpdate, type PotentialMove } from "./GridUpdate";

export function allLegalEatingMovesForCell(
  grid: Grid,
  startRow: number,
  startColumn: number,
) {
  const eatingDxs = [2, -2];
  const possibleEatings: PotentialMove[] = [];
  const startCell = grid[startRow][startColumn];

  if (startCell === EMPTY_VALUE) {
    return possibleEatings;
  }

  for (const dy of eatingDys[startCell]) {
    for (const dx of eatingDxs) {
      const finalRow = startRow + dy;
      const finalColumn = startColumn + dx;
      if (areRowsOutOfBounds(finalRow) || areColumnsOutOfBounds(finalColumn)) {
        continue;
      }
      const finalCell = grid[finalRow][finalColumn];

      const oneBeforeRow = startRow + (Math.abs(dy) - 1) * Math.sign(dy);
      const oneBeforeColumn = startColumn + (Math.abs(dx) - 1) * Math.sign(dx);

      const oneBefore = grid[oneBeforeRow][oneBeforeColumn];

      if (finalCell === EMPTY_VALUE) {
        if (
          gridValToColor[oneBefore] === oppositeColor(gridValToColor[startCell])
        ) {
          possibleEatings.push({
            finalCell: { row: finalRow, column: finalColumn },
            updates: GridUpdate.updateFactory(
              {
                finalRow,
                finalColumn,
              },
              startCell,
              new GridUpdate(oneBeforeRow, oneBeforeColumn),
              new GridUpdate(startRow, startColumn),
            ),
          });
        }
      }
    }
  }
  return possibleEatings;
}

function allCellsForColor(grid: Grid, color: Color) {
  const cells: Cell[] = [];
  forEachCell((row: number, column: number) => {
    if (gridValToColor[grid[row][column]] === color) {
      cells.push({ row, column });
    }
  });
  return cells;
}

export function didColorLose(grid: Grid, color: Color) {
  return !allCellsForColor(grid, color).some(
    ({ row, column }) =>
      allLegalEatingMovesForCell(grid, row, column).length > 0 ||
      allLegalNonEatingMovesForCell(grid, row, column).length > 0,
  );
}

const deepGridCopy = (arr: Grid): Grid =>
  arr.map((r) => r.map((c) => c)) as Grid;

function areRowsOutOfBounds(...indices: number[]) {
  return indices.some((row) => row >= 8 || row < 0);
}

function areColumnsOutOfBounds(...indices: number[]) {
  return indices.some((column) => column >= 8 || column < 0);
}

function allLegalNonEatingMovesForCell(
  grid: Grid,
  startRow: number,
  startColumn: number,
) {
  const movingDxs = [1, -1];

  const possibleMovings: PotentialMove[] = [];
  const startCell = grid[startRow][startColumn];
  if (startCell === EMPTY_VALUE) {
    return possibleMovings;
  }

  for (const dy of movingDys[startCell]) {
    for (const dx of movingDxs) {
      const finalRow = startRow + dy;
      const finalColumn = startColumn + dx;
      if (areRowsOutOfBounds(finalRow) || areColumnsOutOfBounds(finalColumn)) {
        continue;
      }
      const finalCell = grid[finalRow][finalColumn];
      if (finalCell === EMPTY_VALUE) {
        possibleMovings.push({
          finalCell: { row: finalRow, column: finalColumn },
          updates: GridUpdate.updateFactory(
            {
              finalRow,
              finalColumn,
            },
            startCell,
            new GridUpdate(startRow, startColumn),
          ),
        });
      }
    }
  }
  return possibleMovings;
}

export class BoardState {
  grid: Grid;
  turn: Color;
  flaggedCell?: Cell;
  lastMove?: Move;

  constructor({
    grid,
    turn,
    flaggedCell,
    lastMove,
  }: {
    flaggedCell?: Cell;
    lastMove?: Move;
    grid: Grid;
    turn: Color;
  }) {
    this.grid = grid;
    this.turn = turn;
    this.flaggedCell = flaggedCell;
    this.lastMove = lastMove;
  }

  updatedGrid(updates: GridUpdate[]) {
    return new BoardState({
      ...this,
      grid: BoardState.computeGrid(this.grid, updates),
    });
  }

  afterMove(start: Cell, { finalCell, updates }: PotentialMove) {
    const grid = BoardState.computeGrid(this.grid, updates);
    const { row: startRow, column: startColumn } = start;
    const { row: finalRow, column: finalColumn } = finalCell;
    const continueJump =
      Math.abs(finalRow - startRow) === 2 &&
      allLegalEatingMovesForCell(grid, finalRow, finalColumn).length > 0;
    return new BoardState({
      grid,
      turn: continueJump ? this.turn : oppositeColor(this.turn),
      flaggedCell: continueJump ? finalCell : undefined,
      lastMove: { startRow, startColumn, finalRow, finalColumn },
    });
  }

  tryMove({ startRow, startColumn, finalRow, finalColumn }: Move) {
    const move = this.movesFrom(startRow, startColumn).find(
      ({ finalCell }) =>
        finalCell.row === finalRow && finalCell.column === finalColumn,
    );
    if (move)
      return this.afterMove({ row: startRow, column: startColumn }, move);
    return undefined;
  }

  getAllLegalMovesForColor() {
    const cells = this.flaggedCell
      ? [this.flaggedCell]
      : allCellsForColor(this.grid, this.turn);
    const collect = (generate: typeof allLegalEatingMovesForCell) =>
      cells
        .map(
          (cell) => [cell, generate(this.grid, cell.row, cell.column)] as const,
        )
        .filter(([, moves]) => moves.length);
    const jumps = collect(allLegalEatingMovesForCell);
    if (this.flaggedCell || jumps.length) return jumps;
    return collect(allLegalNonEatingMovesForCell);
  }

  get piecesThatCanMove() {
    return this.getAllLegalMovesForColor().map(([cell]) => cell);
  }

  private movesFrom(row: number, column: number) {
    return (
      this.getAllLegalMovesForColor().find(
        ([cell]) => cell.row === row && cell.column === column,
      )?.[1] ?? []
    );
  }

  getLegalTargets(startRow: number, startColumn: number) {
    return this.movesFrom(startRow, startColumn).map(
      ({ finalCell }) => finalCell,
    );
  }

  static computeGrid(grid: Grid, updates: GridUpdate[]) {
    const gridCopy = deepGridCopy(grid);
    for (const {
      indices: { row, column },
      value,
    } of updates) {
      gridCopy[row][column] = value;
    }
    return gridCopy;
  }

  serialize(): SerializedState {
    const classToAlias = ["b", "B", "r", "R", "-"];
    return {
      grid: this.grid
        .map((r) => {
          return r.map((c) => classToAlias[c]).join("");
        })
        .join("\n"),
      turn: this.turn,
      flaggedCell: this.flaggedCell,
    };
  }

  static deserialize({ grid, turn, flaggedCell }: SerializedState) {
    const board = new BoardState({ grid: computeGridFromString(grid), turn });
    if (flaggedCell) {
      const { row, column } = flaggedCell;
      if (
        Number.isInteger(row) &&
        Number.isInteger(column) &&
        gridValToColor[board.grid[row]?.[column]] === turn &&
        allLegalEatingMovesForCell(board.grid, row, column).length
      ) {
        board.flaggedCell = flaggedCell;
      }
    }
    return board;
  }
}
