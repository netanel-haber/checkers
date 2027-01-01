// Four playable squares per row, numbered from the top left.
// A bit at 4 * row + (column >> 1) is the same square in all three masks.
export function square(row: number, column: number) {
  return row * 4 + (column >> 1);
}

export function column(index: number) {
  return (index % 4) * 2 + (1 - ((index >> 2) & 1));
}

// Work backwards from legal destinations to possible source squares.
// One diagonal changes the index by four. The other changes by three
// or five depending on row parity. Exclude sources at the board edges.
function downDiagonal(targets: number) {
  return ((targets >>> 5) & 0x07070707) | ((targets >>> 3) & 0xe0e0e0e0);
}

function upDiagonal(targets: number) {
  return ((targets << 3) & 0x07070707) | ((targets << 5) & 0xe0e0e0e0);
}

export function movers(down: number, up: number, empty: number) {
  return (
    (down & ((empty >>> 4) | downDiagonal(empty))) |
    (up & ((empty << 4) | upDiagonal(empty)))
  );
}

// Transpose the mover calculation to project sources onto destinations.
export function stepTargets(down: number, up: number) {
  return (down << 4) | upDiagonal(down) | (up >>> 4) | downDiagonal(up);
}

// A two-step diagonal uses one of each shift, with an enemy between.
export function jumpers(
  down: number,
  up: number,
  enemy: number,
  empty: number,
) {
  let result = 0;
  if (down) {
    const across = (enemy & downDiagonal(empty)) >>> 4;
    result |= down & (across | downDiagonal(enemy & (empty >>> 4)));
  }
  if (up) {
    const across = (enemy & upDiagonal(empty)) << 4;
    result |= up & (across | upDiagonal(enemy & (empty << 4)));
  }
  return result;
}
