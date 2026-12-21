import { IPalette } from "../vision-common/color";
import { Cell } from "./pieces";

export type BlockColor = "colorA" | "colorB";

export interface IBoardContents {
	active: readonly Cell[];
	activeColor: BlockColor;
	// A landed block's colour, or null for an empty square.
	colorAt: (x: number, y: number) => BlockColor | null;
}

export function boardPixelSize(columns: number, rows: number, cellSize: number, gridWidth: number): { height: number; width: number } {
	return {
		height: rows * cellSize + (rows + 1) * gridWidth,
		width: columns * cellSize + (columns + 1) * gridWidth,
	};
}

// The largest whole-pixel square size, no bigger than requested, that fits the available space.
export function fitCellSize(requested: number, columns: number, rows: number, gridWidth: number, maxWidth: number, maxHeight: number): number {
	const byWidth = Math.floor((maxWidth - (columns + 1) * gridWidth) / columns);
	const byHeight = Math.floor((maxHeight - (rows + 1) * gridWidth) / rows);
	return Math.max(2, Math.min(requested, byWidth, byHeight));
}

// Draws a board of squares: gridlines in colour C, empty squares in D, and each block in its own colour, A or B.
export class BoardCanvas {
	public readonly canvas: HTMLCanvasElement;
	private cellSize = 1;
	private columns = 1;
	private readonly context: CanvasRenderingContext2D;
	private gridWidth = 0;
	private rows = 1;

	public constructor(canvas: HTMLCanvasElement) {
		this.canvas = canvas;
		// Ask for a wide-colour surface; browsers without it quietly give an sRGB one (see color.ts).
		this.context = canvas.getContext("2d", { colorSpace: "display-p3" }) as CanvasRenderingContext2D;
	}

	public draw(palette: IPalette, contents: IBoardContents): void {
		const ctx = this.context;
		const { width, height } = boardPixelSize(this.columns, this.rows, this.cellSize, this.gridWidth);

		ctx.fillStyle = this.gridWidth > 0 ? palette.colorC : palette.colorD;
		ctx.fillRect(0, 0, width, height);

		for (let y = 0; y < this.rows; y++) {
			for (let x = 0; x < this.columns; x++) {
				const color = contents.colorAt(x, y);
				this.fillCell(x, y, color ? palette[color] : palette.colorD);
			}
		}

		for (const [x, y] of contents.active) {
			if (y >= 0 && y < this.rows && x >= 0 && x < this.columns) {
				this.fillCell(x, y, palette[contents.activeColor]);
			}
		}
	}

	// Sizes the canvas in CSS pixels and backs it with device pixels so lines stay crisp on retina screens.
	public setLayout(columns: number, rows: number, cellSize: number, gridWidth: number): void {
		this.columns = columns;
		this.rows = rows;
		this.cellSize = cellSize;
		this.gridWidth = gridWidth;

		const { width, height } = boardPixelSize(columns, rows, cellSize, gridWidth);
		const ratio = window.devicePixelRatio || 1;
		this.canvas.width = Math.round(width * ratio);
		this.canvas.height = Math.round(height * ratio);
		this.canvas.style.width = `${width}px`;
		this.canvas.style.height = `${height}px`;
		this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
	}

	private fillCell(x: number, y: number, color: string): void {
		const step = this.cellSize + this.gridWidth;
		this.context.fillStyle = color;
		this.context.fillRect(this.gridWidth + x * step, this.gridWidth + y * step, this.cellSize, this.cellSize);
	}
}
