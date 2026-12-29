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

// Shapes are drawn on this clear layer first, then laid over the background in one go.
const layerCanvas = document.createElement("canvas");

// Where shapes on the layer overlap, each colour channel keeps the brighter of the two ("lighten"), so red and green
// make yellow and both eyes still see their own shape. Two of the same colour stay that colour rather than adding up
// to something brighter. A separate layer keeps the background colour from mixing in.
function openLayer(context: CanvasRenderingContext2D): CanvasRenderingContext2D {
	const { height, width } = context.canvas;
	if (layerCanvas.width !== width || layerCanvas.height !== height) {
		layerCanvas.width = width;
		layerCanvas.height = height;
	}
	const layer = layerCanvas.getContext("2d", { colorSpace: "display-p3" }) as CanvasRenderingContext2D;
	layer.setTransform(1, 0, 0, 1, 0, 0);
	layer.clearRect(0, 0, width, height);
	layer.setTransform(context.getTransform());
	layer.globalCompositeOperation = "lighten";
	layer.lineJoin = "round";
	return layer;
}

function closeLayer(context: CanvasRenderingContext2D): void {
	context.save();
	context.setTransform(1, 0, 0, 1, 0, 0);
	context.drawImage(layerCanvas, 0, 0);
	context.restore();
}

// Each draw takes dx, a sideways nudge for depth mode, and uses the context's current colour.

function drawAsteroid(context: CanvasRenderingContext2D, game: IGame, asteroid: IAsteroid, dx: number): void {
	context.lineWidth = 3;
	for (const [x, y] of copies(game, asteroid.x + dx, asteroid.y, asteroid.radius * 1.1 + Math.abs(dx))) {
		// A hit shows as a moment of outline only, staying in the asteroid's own colours so nothing new reaches either eye.
		if (asteroid.hitFlash > 0) {
			context.stroke(asteroidPath(asteroid, x, y));
		} else {
			context.fill(asteroidPath(asteroid, x, y));
		}
	}
}

function drawShots(context: CanvasRenderingContext2D, game: IGame, dx: number): void {
	for (const shot of game.shots) {
		context.beginPath();
		context.arc(shot.x + dx, shot.y, SHOT_RADIUS, 0, Math.PI * 2);
		context.fill();
	}
}

function drawShipCopies(context: CanvasRenderingContext2D, game: IGame, dx: number): void {
	const { invulnerable, x, y } = game.ship;
	const hidden = invulnerable > 0 && Math.floor(invulnerable / BLINK_SECONDS) % 2 === 0;
	if (!hidden) {
		context.lineWidth = 2;
		for (const [cx, cy] of copies(game, x + dx, y, SHIP_RADIUS * 1.6 + Math.abs(dx))) {
			drawShip(context, game, cx, cy);
		}
	}
}

interface IStar {
	// Between 0 and 1.
	brightness: number;
	radius: number;
	x: number;
	y: number;
}

// About one star for every this many square pixels.
const STAR_AREA = 5000;
let stars: IStar[] = [];
let starField = "";

// A fixed scattering of small, dim stars, made again only when the field changes size.
function starsFor(game: IGame): IStar[] {
	const key = `${game.width}x${game.height}`;
	if (key !== starField) {
		starField = key;
		stars = Array.from({ length: Math.round(game.width * game.height / STAR_AREA) }, () => ({
			brightness: 0.25 + Math.random() * 0.55,
			radius: 0.5 + Math.random() * 0.9,
			x: Math.random() * game.width,
			y: Math.random() * game.height,
		}));
	}
	return stars;
}

// The stars sit behind everything. Flat, they're in colour C for both eyes. In depth mode they're a colour A and
// colour B pair at the full separation away, so they sit behind everything in depth too. Where a pair overlaps, the
// brighter of each channel wins, as on the layer, so neither eye's copy is cut.
function drawStars(context: CanvasRenderingContext2D, game: IGame, colors: IColorSettings, paint: (hex: string) => string, half: number | null): void {
	const passes: [string, number][] = half === null ? [[colors.colorC, 0]] : [[colors.colorA, -half], [colors.colorB, half]];
	context.save();
	context.globalCompositeOperation = "lighten";
	for (const [color, dx] of passes) {
		context.fillStyle = paint(color);
		for (const star of starsFor(game)) {
			context.globalAlpha = star.brightness;
			context.beginPath();
			context.arc(star.x + dx, star.y, star.radius, 0, Math.PI * 2);
			context.fill();
		}
	}
	context.restore();
}

// depthSeparation, in pixels, turns on depth mode; null draws flat.
//
// Flat: each asteroid is in colour A or B, so only one eye sees it, and the ship and shots are in colour C for both.
//
// Depth mode: asteroids are still in colour A or B, except a third that are in depth. Those, and the ship and its
// shots, are drawn once in colour A and once in colour B, the two copies set apart sideways, so the eyes have to fuse
// them and see them in depth. Colour A is taken as the left eye's, as with a red lens on the left. Things toward you
// (base in) have colour A's copy on the right; things away from you (base out) have it on the left. The ship and its
// shots always come toward you, set apart by the full separation; each asteroid in depth has its own amount, anywhere
// from the full separation away to the full separation toward.
export function drawGame(context: CanvasRenderingContext2D, game: IGame, colors: IColorSettings, depthSeparation: number | null = null): void {
	const paint = (hex: string) => paintColor(hex, colors.nativePrimaries);
	context.fillStyle = paint(colors.colorD);
	context.fillRect(0, 0, game.width, game.height);
	context.lineJoin = "round";

	// Everything but the background shakes together.
	context.save();
	if (game.shake > 0) {
		const angle = Math.random() * Math.PI * 2;
		context.translate(Math.cos(angle) * game.shake, Math.sin(angle) * game.shake);
	}

	const half = (depthSeparation ?? 0) / 2;
	drawStars(context, game, colors, paint, depthSeparation === null ? null : half);
	const layer = openLayer(context);
	for (const eye of ["colorA", "colorB"] as const) {
		layer.fillStyle = layer.strokeStyle = paint(colors[eye]);
		// The nudge for something toward you, as this eye sees it.
		const toward = eye === "colorA" ? half : -half;
		for (const asteroid of game.asteroids) {
			if (asteroid.look === eye) {
				drawAsteroid(layer, game, asteroid, 0);
			} else if (asteroid.look === "depth") {
				drawAsteroid(layer, game, asteroid, asteroid.depth * toward);
			}
		}
		if (depthSeparation !== null) {
			drawShots(layer, game, toward);
			drawShipCopies(layer, game, toward);
		}
	}
	closeLayer(context);

	if (depthSeparation === null) {
		context.fillStyle = context.strokeStyle = paint(colors.colorC);
		drawShots(context, game, 0);
		drawShipCopies(context, game, 0);
	}
	context.restore();
}
