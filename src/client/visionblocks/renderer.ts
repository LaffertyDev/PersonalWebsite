import { IPalette } from "../vision-common/color";
import { Cell } from "./pieces";

export type BlockColor = "colorA" | "colorB";

export interface IBoardContents {
	active: readonly Cell[];
	activeColor: BlockColor;
	// A landed block's colour, or null for an empty square.
	colorAt: (x: number, y: number) => BlockColor | null;
}

// With guides on, a strip this wide runs round all four sides of the board for the markers.
function guideGutter(cellSize: number): number {
	return Math.max(5, Math.round(cellSize * 0.4));
}

interface IBlock {
	color: BlockColor;
	// The falling piece, as opposed to what has landed.
	falling: boolean;
	x: number;
	y: number;
}

export function boardPixelSize(columns: number, rows: number, cellSize: number, gridWidth: number, guides = false): { height: number; width: number } {
	const margin = guides ? guideGutter(cellSize) * 2 : 0;
	return {
		height: rows * cellSize + (rows + 1) * gridWidth + margin,
		width: columns * cellSize + (columns + 1) * gridWidth + margin,
	};
}

// The largest whole-pixel square size, no bigger than requested, that fits the available space.
export function fitCellSize(requested: number, columns: number, rows: number, gridWidth: number, maxWidth: number, maxHeight: number, guides = false): number {
	const byWidth = Math.floor((maxWidth - (columns + 1) * gridWidth) / columns);
	const byHeight = Math.floor((maxHeight - (rows + 1) * gridWidth) / rows);
	let size = Math.max(2, Math.min(requested, byWidth, byHeight));
	// The guides' strips take room too.
	for (; size > 2; size--) {
		const { height, width } = boardPixelSize(columns, rows, size, gridWidth, guides);
		if (width <= maxWidth && height <= maxHeight) {
			break;
		}
	}
	return size;
}

// Draws a board of squares: gridlines in colour C, empty squares in D, and each block in its own colour, A or B.
//
// With guides on, markers in a strip round the edges line up with the falling piece: its columns along the top and
// bottom, its rows down the left and right. They're drawn in both colours A and B, so both eyes see them. Each piece
// is also outlined in the other colour (see drawOutlines).
export class BoardCanvas {
	public readonly canvas: HTMLCanvasElement;
	private cellSize = 1;
	private columns = 1;
	private readonly context: CanvasRenderingContext2D;
	private gridWidth = 0;
	private guides = false;
	private outlines = false;
	private rows = 1;

	public constructor(canvas: HTMLCanvasElement) {
		this.canvas = canvas;
		// Ask for a wide-colour surface; browsers without it quietly give an sRGB one (see color.ts).
		this.context = canvas.getContext("2d", { colorSpace: "display-p3" }) as CanvasRenderingContext2D;
	}

	public draw(palette: IPalette, contents: IBoardContents): void {
		const ctx = this.context;
		const { width, height } = boardPixelSize(this.columns, this.rows, this.cellSize, this.gridWidth);
		const gutter = this.guides ? guideGutter(this.cellSize) : 0;

		if (this.guides) {
			ctx.fillStyle = palette.colorD;
			ctx.fillRect(0, 0, width + gutter * 2, height + gutter * 2);
			this.drawGuides(palette, contents.active, gutter, width, height);
		}

		ctx.save();
		ctx.translate(gutter, gutter);
		ctx.fillStyle = this.gridWidth > 0 ? palette.colorC : palette.colorD;
		ctx.fillRect(0, 0, width, height);

		const blocks: IBlock[] = [];
		for (let y = 0; y < this.rows; y++) {
			for (let x = 0; x < this.columns; x++) {
				const color = contents.colorAt(x, y);
				this.fillCell(x, y, color ? palette[color] : palette.colorD);
				if (color) {
					blocks.push({ color, falling: false, x, y });
				}
			}
		}

		for (const [x, y] of contents.active) {
			if (y >= 0 && y < this.rows && x >= 0 && x < this.columns) {
				this.fillCell(x, y, palette[contents.activeColor]);
				blocks.push({ color: contents.activeColor, falling: true, x, y });
			}
		}

		if (this.outlines) {
			this.drawOutlines(palette, blocks);
		}
		ctx.restore();
	}

	// Sizes the canvas in CSS pixels and backs it with device pixels so lines stay crisp on retina screens.
	// guides turns on the edge markers and the piece outlines; outlines alone is for a board too small for markers.
	public setLayout(columns: number, rows: number, cellSize: number, gridWidth: number, guides = false, outlines = guides): void {
		this.guides = guides;
		this.outlines = outlines;
		this.columns = columns;
		this.rows = rows;
		this.cellSize = cellSize;
		this.gridWidth = gridWidth;

		const { width, height } = boardPixelSize(columns, rows, cellSize, gridWidth, guides);
		const ratio = window.devicePixelRatio || 1;
		this.canvas.width = Math.round(width * ratio);
		this.canvas.height = Math.round(height * ratio);
		this.canvas.style.width = `${width}px`;
		this.canvas.style.height = `${height}px`;
		this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
	}

	// width and height are the board's own, without the strips.
	private drawGuides(palette: IPalette, active: readonly Cell[], gutter: number, width: number, height: number): void {
		const ctx = this.context;
		const step = this.cellSize + this.gridWidth;
		// A little space between the markers and the board, and the canvas edge.
		const inset = Math.max(1, Math.round(gutter * 0.2));
		const thickness = gutter - inset * 2;
		const columns = new Set(active.filter(([x]) => x >= 0 && x < this.columns).map(([x]) => x));
		const rows = new Set(active.filter(([, y]) => y >= 0 && y < this.rows).map(([, y]) => y));

		ctx.save();
		// Each colour keeps the brighter of each channel, so A and B together show in both eyes.
		ctx.globalCompositeOperation = "lighten";
		for (const color of [palette.colorA, palette.colorB]) {
			ctx.fillStyle = color;
			for (const x of columns) {
				const left = gutter + this.gridWidth + x * step;
				ctx.fillRect(left, inset, this.cellSize, thickness);
				ctx.fillRect(left, gutter + height + inset, this.cellSize, thickness);
			}
			for (const y of rows) {
				const top = gutter + this.gridWidth + y * step;
				ctx.fillRect(inset, top, thickness, this.cellSize);
				ctx.fillRect(gutter + width + inset, top, thickness, this.cellSize);
			}
		}
		ctx.restore();
	}

	// Each piece's edges, drawn just inside its squares in the other colour, A round B and B round A, so the eye that
	// can't see a piece still sees its outline. The gridlines keep their own colour. An edge is drawn wherever a square
	// doesn't continue into another of the same colour, the falling piece apart from what has landed.
	private drawOutlines(palette: IPalette, blocks: readonly IBlock[]): void {
		const ctx = this.context;
		const step = this.cellSize + this.gridWidth;
		const size = this.cellSize;
		// As thick as the gridlines, or a tenth of a square without them, and never more than a third of one.
		const line = Math.max(1, Math.min(this.gridWidth || Math.round(size / 10), Math.floor(size / 3)));
		const key = (x: number, y: number, falling: boolean) => `${x},${y},${falling}`;
		const colors = new Map(blocks.map((block) => [key(block.x, block.y, block.falling), block.color]));
		const joins = (block: IBlock, dx: number, dy: number) =>
			colors.get(key(block.x + dx, block.y + dy, block.falling)) === block.color;

		for (const block of blocks) {
			const left = this.gridWidth + block.x * step;
			const top = this.gridWidth + block.y * step;
			ctx.fillStyle = palette[block.color === "colorA" ? "colorB" : "colorA"];
			if (!joins(block, 0, -1)) {
				ctx.fillRect(left, top, size, line);
			}
			if (!joins(block, 0, 1)) {
				ctx.fillRect(left, top + size - line, size, line);
			}
			if (!joins(block, -1, 0)) {
				ctx.fillRect(left, top, line, size);
			}
			if (!joins(block, 1, 0)) {
				ctx.fillRect(left + size - line, top, line, size);
			}
		}
	}

	private fillCell(x: number, y: number, color: string): void {
		const step = this.cellSize + this.gridWidth;
		this.context.fillStyle = color;
		this.context.fillRect(this.gridWidth + x * step, this.gridWidth + y * step, this.cellSize, this.cellSize);
	}
}
