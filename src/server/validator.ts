// Server-side replay validator for ChessMorph.
// Pure function, no Devvit imports, so it can be unit-tested with plain node.

export const KING = 0, PAWN = 1, ROOK = 2, KNIGHT = 3, QUEEN = 4, BISHOP = 5;
const EMPTY = -1;

// ---- RULE ASSUMPTIONS: confirm these against the Godot game ----------------
const CAPTURE_ONLY = false;     // every move must capture an enemy
const MORPH_ON_CAPTURE = true; // player becomes the type of the captured piece
const PAWN_DY = -1;            // "up" = y decreases (y = 0 is the top row)
// Not implemented: pawn double-step, promotion, en passant.
// ---------------------------------------------------------------------------

export type Level = {
    id: number;
    width: number;
    height: number;
    pieces: number[];    // piece ids, includes the player's piece
    player_idx?: number;  // index into pieces / positions
    positions: number[]; // x + y * width, same indexing as pieces
};

export type Verdict =
    | { valid: true; moves: number }
    | { valid: false; error: string };

const MAX_HISTORY = 256;

export function validate(level: Level, history: Uint8Array): Verdict {
    const pIdx = level.player_idx ?? 0;
    const { width: w, height: h } = level;
    const cells = w * h;

    if (history.length < 2) return bad('too_short');
    if (history.length > MAX_HISTORY) return bad('too_long');

    // Build the board with enemies only; the player is tracked separately.
    const board = new Int8Array(cells).fill(EMPTY);
    let enemies = 0;
    for (let i = 0; i < level.pieces.length; i++) {
        if (i === pIdx) continue;
        const pos = level.positions[i];
        if (pos < 0 || pos >= cells || board[pos] !== EMPTY) return bad('bad_level');
        board[pos] = level.pieces[i];
        enemies++;
    }

    let pos = level.positions[pIdx];
    let type = level.pieces[pIdx];

    if (history[0] !== pos) return bad('wrong_start');

    for (let i = 1; i < history.length; i++) {
        const to = history[i];
        if (to >= cells) return bad('out_of_board');
        const target = board[to];
        const isCapture = target !== EMPTY;

        if (CAPTURE_ONLY && !isCapture) return bad('not_a_capture');
        if (!legal(type, pos, to, w, board, isCapture)) return bad('illegal_move');

        if (isCapture) {
            board[to] = EMPTY;
            enemies--;
            if (MORPH_ON_CAPTURE) type = target;
        }
        pos = to;
    }

    if (enemies !== 0) return bad('not_solved');
    return { valid: true, moves: history.length - 1 };
}

function bad(error: string): Verdict {
    return { valid: false, error };
}

function legal(
    type: number, from: number, to: number, w: number,
    board: Int8Array, isCapture: boolean,
): boolean {
    if (from === to) return false;
    const fx = from % w, fy = Math.floor(from / w);
    const tx = to % w, ty = Math.floor(to / w);
    const dx = tx - fx, dy = ty - fy;
    const adx = Math.abs(dx), ady = Math.abs(dy);

    switch (type) {
        case KING:
            return Math.max(adx, ady) === 1;
        case KNIGHT:
            return (adx === 1 && ady === 2) || (adx === 2 && ady === 1);
        case PAWN:
            if (adx === 1 && dy === PAWN_DY) return isCapture;
            if (dx === 0 && dy === PAWN_DY) return !isCapture;
            return false;
        case ROOK:
            return (dx === 0 || dy === 0) && pathClear(fx, fy, tx, ty, w, board);
        case BISHOP:
            return adx === ady && pathClear(fx, fy, tx, ty, w, board);
        case QUEEN:
            return (dx === 0 || dy === 0 || adx === ady) && pathClear(fx, fy, tx, ty, w, board);
        default:
            return false;
    }
}

// True if every cell strictly between (fx,fy) and (tx,ty) is empty.
function pathClear(
    fx: number, fy: number, tx: number, ty: number, w: number, board: Int8Array,
): boolean {
    const sx = Math.sign(tx - fx), sy = Math.sign(ty - fy);
    let x = fx + sx, y = fy + sy;
    while (x !== tx || y !== ty) {
        if (board[x + y * w] !== EMPTY) return false;
        x += sx;
        y += sy;
    }
    return true;
}

// Usage in the submit route:
//   const history = new Uint8Array(Buffer.from(req.body.history, 'base64'));
//   const verdict = validate(LEVELS[levelId], history);
