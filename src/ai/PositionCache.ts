// Each layout describes one player's pieces, regardless of whose turn it
// is. One search can reuse it against many different opposing layouts.
const EXACT = 1;
const LOWER = 2;
const UPPER = 3;
const SLOT_MASK = 0xfff;
const TAG_MASK = 0x3fff;
const LAYOUT_MASK = 0x7ff;

export class PositionCache {
  private readonly pieces: Int32Array;
  private readonly crowns: Int32Array;
  private readonly entries: Int32Array;
  private readonly preferred: Uint8Array;

  constructor(readonly bits: 10 | 11) {
    const size = 1 << bits;
    this.pieces = new Int32Array(size);
    this.crowns = new Int32Array(size);
    this.entries = new Int32Array(2 * size);
    this.preferred = new Uint8Array(size);
  }

  clear() {
    this.entries.fill(0);
    this.preferred.fill(0);
    // An empty piece mask marks an unused ID, so stale crowns are ignored.
    this.pieces.fill(0);
  }

  private intern(pieces: number, kings: number) {
    const crowns = pieces & kings;
    const mix = Math.imul(pieces, 0x9e3779b1) ^ Math.imul(crowns, 0x85ebca6b);
    let id = mix >>> (32 - this.bits);
    // An odd step visits distinct slots in a power-of-two dictionary.
    const step = mix | 1;
    // Never reassign a live ID. A full probe sequence skips caching this
    // node without invalidating any positions that share either layout.
    for (let i = 0; i < 5; i++) {
      const existing = this.pieces[id];
      if (!existing) {
        this.pieces[id] = pieces;
        this.crowns[id] = crowns;
        return id;
      }
      if (existing === pieces && this.crowns[id] === crowns) return id;
      id = (id + step) & (this.pieces.length - 1);
    }
    return -1;
  }

  // Only complete turns are indexed. For a fixed root, remaining depth
  // determines the side to move. Depth 2..9 takes three bits.
  address(own: number, enemy: number, kings: number, depth: number) {
    if (!own || !enemy || depth < 2 || depth > 9) return -1;
    const a = this.intern(own, kings);
    const b = this.intern(enemy, kings);
    if (a < 0 || b < 0) return -1;

    // The slot itself stores the second ID. For a given tag, XOR is
    // reversible, so equal slots and tags imply identical layout pairs.
    const tag = a | ((depth - 2) << 11);
    const slot = (Math.imul(tag, 0x9e3779b1) >>> (31 - this.bits)) ^ b;
    return (tag << 12) | slot;
  }

  read(address: number, alpha: number, beta: number) {
    const entry = this.entries[address & SLOT_MASK];
    if ((entry & TAG_MASK) !== address >>> 12) return undefined;
    const bound = (entry >>> 14) & 3;
    const value = entry >> 16;
    if (
      bound === EXACT ||
      (bound === LOWER && value >= beta) ||
      (bound === UPPER && value <= alpha)
    )
      return value;
    return undefined;
  }

  // The first 11 tag bits identify the moving player's layout alone.
  // Reuse its best source against other opponents only for move ordering.
  preferredSource(address: number) {
    const square = this.preferred[(address >>> 12) & LAYOUT_MASK];
    return square ? 1 << (square - 1) : 0;
  }

  write(
    address: number,
    value: number,
    alpha: number,
    beta: number,
    source: number,
  ) {
    // Store square + 1 so zero can mean no preference.
    this.preferred[(address >>> 12) & LAYOUT_MASK] = 32 - Math.clz32(source);
    const bound = value <= alpha ? UPPER : value >= beta ? LOWER : EXACT;
    // Signed half-points (16 bits), bound (2), layout ID and depth (14).
    this.entries[address & SLOT_MASK] =
      (value << 16) | (bound << 14) | (address >>> 12);
  }
}

// Each worker runs one synchronous search at a time. Reuse its buffers
// across searches, but never reuse IDs or bounds from a previous root.
let cache: PositionCache | undefined;

export function startCache(depth: number) {
  if (depth < 7) return undefined;
  const bits = depth >= 9 ? 11 : 10;
  if (cache?.bits === bits) cache.clear();
  else cache = new PositionCache(bits);
  return cache;
}
