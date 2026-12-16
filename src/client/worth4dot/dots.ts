import { combinedColor, IColorSettings, paintColor } from "../vision-common/color";
import { IDotGeometry } from "./settings";

type Point = readonly [number, number];

// Size of the whole diamond with both colours lined up.
export function diamondSize(g: IDotGeometry): { height: number; width: number } {
	return { height: g.verticalGap + g.radius * 2, width: g.horizontalGap + g.radius * 2 };
}

// Sizes the canvas in CSS pixels, backed by device pixels so edges stay crisp on retina screens.
export function prepareCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
	const ratio = window.devicePixelRatio || 1;
	canvas.width = Math.round(width * ratio);
	canvas.height = Math.round(height * ratio);
	canvas.style.width = `${width}px`;
	canvas.style.height = `${height}px`;
	// A wide-colour surface where supported (see color.ts).
	const context = canvas.getContext("2d", { colorSpace: "display-p3" }) as CanvasRenderingContext2D;
	context.setTransform(ratio, 0, 0, ratio, 0, 0);
	return context;
}

function circle([x, y]: Point, g: IDotGeometry): Path2D {
	const path = new Path2D();
	path.arc(x, y, g.radius, 0, Math.PI * 2);
	const hole = g.radius - g.lineWidth;
	if (g.lineWidth > 0 && hole > 0) {
		path.moveTo(x + hole, y);
		path.arc(x, y, hole, 0, Math.PI * 2);
	}
	return path;
}

// Draws the dots around the origin of the context: colour A at offsetX, colour B the same distance the other way.
export function drawDots(context: CanvasRenderingContext2D, g: IDotGeometry, colors: IColorSettings, offsetX: number): void {
	const [x, y] = [g.horizontalGap / 2, g.verticalGap / 2];
	const a = ([[-x, 0], [x, 0], [0, y]] as Point[]).map(([px, py]) => circle([px + offsetX, py], g));
	const b = ([[0, -y], [0, y]] as Point[]).map(([px, py]) => circle([px - offsetX, py], g));
	const paint = (hex: string) => paintColor(hex, colors.nativePrimaries);

	context.fillStyle = paint(colors.colorA);
	a.forEach((path) => context.fill(path, "evenodd"));
	context.fillStyle = paint(colors.colorB);
	b.forEach((path) => context.fill(path, "evenodd"));

	// Where the colours overlap, show both, so neither eye's dot has a piece missing.
	context.fillStyle = paint(combinedColor(colors));
	for (const pathA of a) {
		for (const pathB of b) {
			context.save();
			context.clip(pathA, "evenodd");
			context.fill(pathB, "evenodd");
			context.restore();
		}
	}
}
