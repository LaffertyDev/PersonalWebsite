import { IColorSettings, paintColor } from "../vision-common/color";
import { BLINK_SECONDS, IAsteroid, IGame, SHIP_RADIUS, SHOT_RADIUS } from "./game";

// Sizes the canvas in CSS pixels, backed by device pixels so edges stay crisp on retina screens. Only reallocates
// when the size changes, since this runs every frame.
export function fitCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
	const ratio = window.devicePixelRatio || 1;
	const [pixelWidth, pixelHeight] = [Math.round(width * ratio), Math.round(height * ratio)];
	if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
		canvas.width = pixelWidth;
		canvas.height = pixelHeight;
		canvas.style.width = `${width}px`;
		canvas.style.height = `${height}px`;
	}
	// A wide-colour surface where supported (see color.ts).
	const context = canvas.getContext("2d", { colorSpace: "display-p3" }) as CanvasRenderingContext2D;
	context.setTransform(ratio, 0, 0, ratio, 0, 0);
	return context;
}

function asteroidPath(asteroid: IAsteroid, x: number, y: number): Path2D {
	const path = new Path2D();
	asteroid.shape.forEach((scale, i) => {
		const angle = asteroid.angle + i / asteroid.shape.length * Math.PI * 2;
		const r = asteroid.radius * scale;
		path.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
	});
	path.closePath();
	return path;
}

// Where something near an edge also shows on the far side, so it slides off one edge and onto the other.
function copies(game: IGame, x: number, y: number, reach: number): [number, number][] {
	const xs = [x, ...x < reach ? [x + game.width] : [], ...x > game.width - reach ? [x - game.width] : []];
	const ys = [y, ...y < reach ? [y + game.height] : [], ...y > game.height - reach ? [y - game.height] : []];
	return xs.flatMap((cx) => ys.map((cy): [number, number] => [cx, cy]));
}

function drawShip(context: CanvasRenderingContext2D, game: IGame, x: number, y: number): void {
	const { angle, thrusting } = game.ship;
	const point = (along: number, across: number): [number, number] => [
		x + Math.cos(angle) * along - Math.sin(angle) * across,
		y + Math.sin(angle) * along + Math.cos(angle) * across,
	];
	const r = SHIP_RADIUS;

	context.beginPath();
	context.moveTo(...point(r * 1.3, 0));
	context.lineTo(...point(-r, r * 0.85));
	context.lineTo(...point(-r * 0.55, 0));
	context.lineTo(...point(-r, -r * 0.85));
	context.closePath();
	context.fill();

	if (thrusting) {
		context.beginPath();
		context.moveTo(...point(-r * 0.8, r * 0.4));
		context.lineTo(...point(-r * 1.6, 0));
		context.lineTo(...point(-r * 0.8, -r * 0.4));
		context.stroke();
	}
}

export function drawGame(context: CanvasRenderingContext2D, game: IGame, colors: IColorSettings): void {
	const paint = (hex: string) => paintColor(hex, colors.nativePrimaries);
	context.fillStyle = paint(colors.colorD);
	context.fillRect(0, 0, game.width, game.height);
	context.lineJoin = "round";

	for (const asteroid of game.asteroids) {
		context.fillStyle = context.strokeStyle = paint(colors[asteroid.color]);
		context.lineWidth = 3;
		for (const [x, y] of copies(game, asteroid.x, asteroid.y, asteroid.radius * 1.1)) {
			// A hit shows as a moment of outline only, staying in the asteroid's own colour so the other eye can't see it.
			if (asteroid.hitFlash > 0) {
				context.stroke(asteroidPath(asteroid, x, y));
			} else {
				context.fill(asteroidPath(asteroid, x, y));
			}
		}
	}

	context.fillStyle = context.strokeStyle = paint(colors.colorC);
	context.lineWidth = 2;
	for (const shot of game.shots) {
		context.beginPath();
		context.arc(shot.x, shot.y, SHOT_RADIUS, 0, Math.PI * 2);
		context.fill();
	}

	const { invulnerable, x, y } = game.ship;
	const hidden = invulnerable > 0 && Math.floor(invulnerable / BLINK_SECONDS) % 2 === 0;
	if (!hidden) {
		for (const [cx, cy] of copies(game, x, y, SHIP_RADIUS * 1.6)) {
			drawShip(context, game, cx, cy);
		}
	}
}
