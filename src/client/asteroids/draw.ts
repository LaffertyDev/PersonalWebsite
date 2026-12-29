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

// Asteroids are drawn here first, on a clear layer, then laid over the background in one go.
const asteroidLayer = document.createElement("canvas");

// Where asteroids overlap, each colour channel keeps the brighter of the two ("lighten"), so a red and a green
// asteroid make yellow and both eyes still see their own. Two of the same colour stay that colour rather than adding
// up to something brighter. On its own layer so the background colour never mixes in.
function drawAsteroids(context: CanvasRenderingContext2D, game: IGame, paint: (hex: string) => string, colors: IColorSettings): void {
	const { height, width } = context.canvas;
	if (asteroidLayer.width !== width || asteroidLayer.height !== height) {
		asteroidLayer.width = width;
		asteroidLayer.height = height;
	}
	const layer = asteroidLayer.getContext("2d", { colorSpace: "display-p3" }) as CanvasRenderingContext2D;
	layer.setTransform(1, 0, 0, 1, 0, 0);
	layer.clearRect(0, 0, width, height);
	layer.setTransform(context.getTransform());
	layer.globalCompositeOperation = "lighten";
	layer.lineJoin = "round";
	layer.lineWidth = 3;

	for (const asteroid of game.asteroids) {
		layer.fillStyle = layer.strokeStyle = paint(colors[asteroid.color]);
		for (const [x, y] of copies(game, asteroid.x, asteroid.y, asteroid.radius * 1.1)) {
			// A hit shows as a moment of outline only, staying in the asteroid's own colour so the other eye can't see it.
			if (asteroid.hitFlash > 0) {
				layer.stroke(asteroidPath(asteroid, x, y));
			} else {
				layer.fill(asteroidPath(asteroid, x, y));
			}
		}
	}

	context.save();
	context.setTransform(1, 0, 0, 1, 0, 0);
	context.drawImage(asteroidLayer, 0, 0);
	context.restore();
}

export function drawGame(context: CanvasRenderingContext2D, game: IGame, colors: IColorSettings): void {
	const paint = (hex: string) => paintColor(hex, colors.nativePrimaries);
	context.fillStyle = paint(colors.colorD);
	context.fillRect(0, 0, game.width, game.height);
	context.lineJoin = "round";

	drawAsteroids(context, game, paint, colors);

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
