// Draws a random dot stereogram for red/green glasses.
//
// Each eye's picture is the same field of random dots, except inside a circle. There, both pictures show a second
// random field, the circle's surface, and each eye's copy of the circle sits a little to one side. Neither picture on
// its own shows any circle, since its dots look just like the background's; only the difference between the two eyes
// gives it away, so the circle appears in depth when the eyes work together.
//
// Colour A dots are one eye's picture and colour B dots the other's. Where both pictures have a dot, it's drawn in
// both colours, so each eye still sees it.

import { combinedColor, IColorSettings, nativePrimariesAvailable, parseHex, Rgb } from "../vision-common/color";

// Random dots, half of them on. Kept between frames, so moving or resizing the circle doesn't reshuffle them.
export class DotField {
	public readonly columns: number;
	public readonly rows: number;
	private readonly dots: Uint8Array;

	public constructor(columns: number, rows: number) {
		this.columns = columns;
		this.rows = rows;
		this.dots = new Uint8Array(columns * rows);
		for (let i = 0; i < this.dots.length; i++) {
			this.dots[i] = Math.random() < 0.5 ? 1 : 0;
		}
	}

	// Wraps around at the edges, so a shifted copy never runs out of dots.
	public at(column: number, row: number): boolean {
		const x = ((column % this.columns) + this.columns) % this.columns;
		const y = ((row % this.rows) + this.rows) % this.rows;
		return this.dots[y * this.columns + x] === 1;
	}
}

export interface ICircle {
	// In pixels.
	radius: number;
	// How many dots colour A's copy of the circle sits right of centre. Colour B's sits the same distance left.
	shift: number;
	// The centre, in pixels from the top left. The middle when left out.
	x?: number;
	y?: number;
}

// The background and the circle's surface, remade only when the grid changes size.
export class Stereogram {
	private background: DotField | null = null;
	private surface: DotField | null = null;

	public draw(canvas: HTMLCanvasElement, width: number, height: number, dotSize: number, circle: ICircle, colors: IColorSettings): void {
		const columns = Math.ceil(width / dotSize);
		const rows = Math.ceil(height / dotSize);
		if (this.background?.columns !== columns || this.background.rows !== rows) {
			this.background = new DotField(columns, rows);
			this.surface = new DotField(columns, rows);
		}
		const background = this.background;
		const surface = this.surface as DotField;

		const [a, b, both, none] = [colors.colorA, colors.colorB, combinedColor(colors), colors.colorD].map(parseHex);
		const centreX = circle.x === undefined ? columns / 2 : circle.x / dotSize;
		const centreY = circle.y === undefined ? rows / 2 : circle.y / dotSize;
		const radius = circle.radius / dotSize;
		// Whether a dot of a copy of the circle centred `offset` dots right of the middle.
		const inside = (column: number, row: number, offset: number) =>
			(column + 0.5 - centreX - offset) ** 2 + (row + 0.5 - centreY) ** 2 <= radius ** 2;

		paintDots(canvas, width, height, dotSize, colors.nativePrimaries, columns, rows, (column, row) => {
			const inA = inside(column, row, circle.shift);
			const inB = inside(column, row, -circle.shift);
			// The surface moves with each copy of the circle, so both eyes see the same dots on it.
			const dotA = inA ? surface.at(column - circle.shift, row) : background.at(column, row);
			const dotB = inB ? surface.at(column + circle.shift, row) : background.at(column, row);
			return dotA && dotB ? both : dotA ? a : dotB ? b : none;
		});
	}

	// New random dots for the next draw.
	public reshuffle(): void {
		this.background = null;
		this.surface = null;
	}
}

// Fills the canvas with square dots, one colour each (null leaves it clear). The dots are drawn one pixel each on a
// small canvas, then scaled up without smoothing, so every dot keeps hard edges.
export function paintDots(
	canvas: HTMLCanvasElement, width: number, height: number, dotSize: number, native: boolean,
	columns: number, rows: number, colorAt: (column: number, row: number) => Rgb | null,
): void {
	const colorSpace: PredefinedColorSpace = native && nativePrimariesAvailable() ? "display-p3" : "srgb";
	const small = document.createElement("canvas");
	small.width = columns;
	small.height = rows;
	const smallContext = small.getContext("2d", { colorSpace }) as CanvasRenderingContext2D;
	const image = smallContext.createImageData(columns, rows, { colorSpace });
	for (let row = 0; row < rows; row++) {
		for (let column = 0; column < columns; column++) {
			const color = colorAt(column, row);
			if (color) {
				const i = (row * columns + column) * 4;
				image.data.set([...color, 255], i);
			}
		}
	}
	smallContext.putImageData(image, 0, 0);

	const ratio = window.devicePixelRatio || 1;
	canvas.width = Math.round(width * ratio);
	canvas.height = Math.round(height * ratio);
	canvas.style.width = `${width}px`;
	canvas.style.height = `${height}px`;
	const context = canvas.getContext("2d", { colorSpace }) as CanvasRenderingContext2D;
	context.imageSmoothingEnabled = false;
	context.clearRect(0, 0, canvas.width, canvas.height);
	context.drawImage(small, 0, 0, columns * dotSize * ratio, rows * dotSize * ratio);
}
