// The seven four-block pieces, their rotations, and wall-kick tables (the common "SRS" rotation rules).
// Coordinates are [x, y] with y growing downward.

export type PieceKind = "I" | "J" | "L" | "O" | "S" | "T" | "Z";
export type Rotation = 0 | 1 | 2 | 3;
export type Cell = readonly [number, number];

export const PIECE_KINDS: readonly PieceKind[] = ["I", "J", "L", "O", "S", "T", "Z"];

const BASE_SHAPES: Record<PieceKind, readonly string[]> = {
	I: ["....", "XXXX", "....", "...."],
	J: ["X..", "XXX", "..."],
	L: ["..X", "XXX", "..."],
	O: ["XX", "XX"],
	S: [".XX", "XX.", "..."],
	T: [".X.", "XXX", "..."],
	Z: ["XX.", ".XX", "..."],
};

function shapeCells(rows: readonly string[]): Cell[] {
	const cells: Cell[] = [];
	rows.forEach((row, y) => {
		[...row].forEach((ch, x) => {
			if (ch === "X") {
				cells.push([x, y]);
			}
		});
	});
	return cells;
}

// Rotating the bounding matrix clockwise reproduces the standard rotation states exactly.
function rotateClockwise(cells: readonly Cell[], size: number): Cell[] {
	return cells.map(([x, y]) => [size - 1 - y, x] as Cell);
}

function buildRotations(kind: PieceKind): Cell[][] {
	const size = BASE_SHAPES[kind].length;
	const states: Cell[][] = [shapeCells(BASE_SHAPES[kind])];
	for (let i = 1; i < 4; i++) {
		states.push(kind === "O" ? states[0] : rotateClockwise(states[i - 1], size));
	}
	return states;
}

const ROTATIONS: Record<PieceKind, Cell[][]> = {
	I: buildRotations("I"),
	J: buildRotations("J"),
	L: buildRotations("L"),
	O: buildRotations("O"),
	S: buildRotations("S"),
	T: buildRotations("T"),
	Z: buildRotations("Z"),
};

export function pieceCells(kind: PieceKind, rotation: Rotation): readonly Cell[] {
	return ROTATIONS[kind][rotation];
}

export function pieceBoxSize(kind: PieceKind): number {
	return BASE_SHAPES[kind].length;
}

// Kick offsets in the usual y-up notation; flipped to y-down when looked up.
const KICKS_JLSTZ: Record<string, readonly Cell[]> = {
	"01": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
	"10": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
	"12": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
	"21": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
	"23": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
	"32": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
	"30": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
	"03": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};

const KICKS_I: Record<string, readonly Cell[]> = {
	"01": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
	"10": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
	"12": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
	"21": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
	"23": [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
	"32": [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
	"30": [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
	"03": [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

export function kickOffsets(kind: PieceKind, from: Rotation, to: Rotation): Cell[] {
	if (kind === "O") {
		return [[0, 0]];
	}

	const table = kind === "I" ? KICKS_I : KICKS_JLSTZ;
	return table[`${from}${to}`].map(([x, y]) => [x, -y] as Cell);
}
