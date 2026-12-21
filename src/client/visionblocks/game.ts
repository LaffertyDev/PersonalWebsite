import { BlockColor } from "./renderer";
import { Cell, kickOffsets, PIECE_KINDS, pieceBoxSize, pieceCells, PieceKind, Rotation } from "./pieces";

export type GameState = "playing" | "paused" | "over";

// Normally the falling piece is colour A and landed blocks are B. When pieces remember their colour, each one is
// randomly A or B instead, and keeps that colour after it lands.
export interface IQueuedPiece {
	color: BlockColor;
	kind: PieceKind;
}

export interface IActivePiece {
	color: BlockColor;
	kind: PieceKind;
	rotation: Rotation;
	x: number;
	y: number;
}

const CELL_COLORS: readonly (BlockColor | null)[] = [null, "colorA", "colorB"];
const LOCK_DELAY_MS = 500;
const MAX_LOCK_RESETS = 15;
const LINES_PER_LEVEL = 10;
const LINE_SCORES = [0, 100, 300, 500, 800];

// Milliseconds per row of gravity at a given level (the common guideline curve).
export function gravityInterval(level: number): number {
	const capped = Math.min(level, 20);
	return Math.pow(0.8 - (capped - 1) * 0.007, capped - 1) * 1000;
}

export class Game {
	public active: IActivePiece | null = null;
	// One byte per cell, row-major: 0 = empty, otherwise a landed block in the colour CELL_COLORS gives.
	public readonly board: Uint8Array;
	public readonly columns: number;
	public level = 1;
	public lines = 0;
	// Time spent actually playing: paused time and time after game over don't count.
	public playedMs = 0;
	public readonly queue: IQueuedPiece[] = [];
	public readonly rows: number;
	public score = 0;
	public state: GameState = "playing";
	private bag: PieceKind[] = [];
	private gravityElapsed = 0;
	private lockElapsed = 0;
	private lockResets = 0;
	private lowestY = 0;
	private readonly random: () => number;
	private readonly rememberColors: boolean;

	public constructor(columns: number, rows: number, rememberColors = false, random: () => number = Math.random) {
		this.columns = columns;
		this.rows = rows;
		this.rememberColors = rememberColors;
		this.random = random;
		this.board = new Uint8Array(columns * rows);
		this.fillQueue();
		this.spawn();
	}

	public activeCells(): Cell[] {
		return this.active ? this.cellsFor(this.active) : [];
	}

	public colorAt(x: number, y: number): BlockColor | null {
		return CELL_COLORS[this.board[y * this.columns + x]];
	}

	public hardDrop(): void {
		if (!this.active || this.state !== "playing") {
			return;
		}

		let distance = 0;
		while (this.fits({ ...this.active, y: this.active.y + 1 })) {
			this.active.y++;
			distance++;
		}
		this.score += distance * 2;
		this.lock();
	}

	public isLocked(x: number, y: number): boolean {
		return this.board[y * this.columns + x] !== 0;
	}

	public move(dx: number): boolean {
		if (!this.active || this.state !== "playing") {
			return false;
		}

		const moved = { ...this.active, x: this.active.x + dx };
		if (!this.fits(moved)) {
			return false;
		}

		this.active = moved;
		this.onSuccessfulManipulation();
		return true;
	}

	public rotate(direction: 1 | -1): boolean {
		if (!this.active || this.state !== "playing") {
			return false;
		}

		const from = this.active.rotation;
		const to = ((from + direction + 4) % 4) as Rotation;
		for (const [dx, dy] of kickOffsets(this.active.kind, from, to)) {
			const candidate = { ...this.active, rotation: to, x: this.active.x + dx, y: this.active.y + dy };
			if (this.fits(candidate)) {
				this.active = candidate;
				this.onSuccessfulManipulation();
				return true;
			}
		}
		return false;
	}

	public softDrop(): boolean {
		if (!this.active || this.state !== "playing") {
			return false;
		}

		if (!this.stepDown()) {
			return false;
		}

		this.score += 1;
		this.gravityElapsed = 0;
		return true;
	}

	public tick(deltaMs: number): void {
		if (!this.active || this.state !== "playing") {
			return;
		}

		this.playedMs += deltaMs;

		if (this.isGrounded()) {
			this.lockElapsed += deltaMs;
			if (this.lockElapsed >= LOCK_DELAY_MS) {
				this.lock();
			}
			return;
		}

		this.gravityElapsed += deltaMs;
		const interval = gravityInterval(this.level);
		while (this.gravityElapsed >= interval) {
			this.gravityElapsed -= interval;
			if (!this.stepDown()) {
				this.gravityElapsed = 0;
				break;
			}
		}
	}

	public togglePause(): void {
		if (this.state === "playing") {
			this.state = "paused";
		} else if (this.state === "paused") {
			this.state = "playing";
		}
	}

	private cellsFor(piece: IActivePiece): Cell[] {
		return pieceCells(piece.kind, piece.rotation).map(([x, y]) => [x + piece.x, y + piece.y] as Cell);
	}

	private clearLines(): number {
		let cleared = 0;
		for (let y = this.rows - 1; y >= 0; y--) {
			const start = y * this.columns;
			const row = this.board.subarray(start, start + this.columns);
			if (row.every((cell) => cell !== 0)) {
				// Shift everything above down by one row, then re-check this same row.
				this.board.copyWithin(this.columns, 0, start);
				this.board.fill(0, 0, this.columns);
				cleared++;
				y++;
			}
		}
		return cleared;
	}

	private fillQueue(): void {
		while (this.queue.length < 3) {
			if (this.bag.length === 0) {
				this.bag = [...PIECE_KINDS];
				for (let i = this.bag.length - 1; i > 0; i--) {
					const j = Math.floor(this.random() * (i + 1));
					[this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
				}
			}
			const color = !this.rememberColors || this.random() < 0.5 ? "colorA" : "colorB";
			this.queue.push({ color, kind: this.bag.pop() as PieceKind });
		}
	}

	// Cells above the top of the board are allowed so pieces can spawn and rotate there.
	private fits(piece: IActivePiece): boolean {
		return this.cellsFor(piece).every(([x, y]) =>
			x >= 0 && x < this.columns && y < this.rows && (y < 0 || !this.isLocked(x, y)));
	}

	private isGrounded(): boolean {
		return !!this.active && !this.fits({ ...this.active, y: this.active.y + 1 });
	}

	private lock(): void {
		if (!this.active) {
			return;
		}

		let aboveTop = false;
		for (const [x, y] of this.activeCells()) {
			if (y < 0) {
				aboveTop = true;
			} else {
				this.board[y * this.columns + x] = CELL_COLORS.indexOf(this.rememberColors ? this.active.color : "colorB");
			}
		}
		this.active = null;

		if (aboveTop) {
			this.state = "over";
			return;
		}

		const cleared = this.clearLines();
		if (cleared > 0) {
			this.score += LINE_SCORES[Math.min(cleared, 4)] * this.level;
			this.lines += cleared;
			this.level = 1 + Math.floor(this.lines / LINES_PER_LEVEL);
		}
		this.spawn();
	}

	private onSuccessfulManipulation(): void {
		if (this.isGrounded() && this.lockResets < MAX_LOCK_RESETS) {
			this.lockElapsed = 0;
			this.lockResets++;
		}
	}

	private spawn(): void {
		const { color, kind } = this.queue.shift() as IQueuedPiece;
		this.fillQueue();

		const cells = pieceCells(kind, 0);
		const topRow = Math.min(...cells.map(([, y]) => y));
		const piece: IActivePiece = {
			color,
			kind,
			rotation: 0,
			x: Math.floor((this.columns - pieceBoxSize(kind)) / 2),
			y: -topRow,
		};

		this.gravityElapsed = 0;
		this.lockElapsed = 0;
		this.lockResets = 0;
		this.lowestY = piece.y;

		if (!this.fits(piece)) {
			this.state = "over";
			return;
		}
		this.active = piece;
	}

	private stepDown(): boolean {
		if (!this.active) {
			return false;
		}

		const moved = { ...this.active, y: this.active.y + 1 };
		if (!this.fits(moved)) {
			return false;
		}

		this.active = moved;
		if (moved.y > this.lowestY) {
			// Reaching new depth earns a fresh set of lock-delay resets.
			this.lowestY = moved.y;
			this.lockResets = 0;
			this.lockElapsed = 0;
		}
		return true;
	}
}
