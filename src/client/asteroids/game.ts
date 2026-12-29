// The game itself: plain data stepped forward in time, with no drawing or input handling.
// Positions are CSS pixels, the field wraps at its edges, and times are seconds.

import { IRange } from "../vision-common/numbers";

export type AsteroidColor = "colorA" | "colorB";
// How an asteroid is drawn: flat in one colour, for one eye, or in depth mode as a pair for both eyes.
export type AsteroidLook = AsteroidColor | "depth";
export type AsteroidSize = "large" | "medium" | "small";
export type GameState = "playing" | "paused" | "over";

export interface IAsteroid {
	angle: number;
	// For a "depth" asteroid, how far toward you (up to 1) or away from you (down to −1), as a share of the maximum
	// separation. Random for each asteroid, broken pieces included.
	depth: number;
	health: number;
	// Seconds left of the flash showing a hit.
	hitFlash: number;
	look: AsteroidLook;
	radius: number;
	// The outline: each corner's distance from the centre as a fraction of the radius.
	shape: number[];
	size: AsteroidSize;
	spin: number;
	vx: number;
	vy: number;
	x: number;
	y: number;
}

export interface IShot {
	life: number;
	vx: number;
	vy: number;
	x: number;
	y: number;
}

export interface IShip {
	angle: number;
	// Seconds left without taking damage.
	invulnerable: number;
	thrusting: boolean;
	vx: number;
	vy: number;
	x: number;
	y: number;
}

export interface IControls {
	brake: boolean;
	fire: boolean;
	left: boolean;
	right: boolean;
	thrust: boolean;
}

export interface IGameOptions {
	// The ship can't be hit, for the demos on the configure and calibration screens.
	demo: boolean;
	// 0 means unlimited.
	lives: number;
	maxAsteroids: number;
	pickLook: () => AsteroidLook;
	spawnSeconds: number;
	// Multiplies every asteroid's speed.
	speed: number;
}

export interface IGame {
	asteroids: IAsteroid[];
	fireCooldown: number;
	height: number;
	lives: number;
	options: IGameOptions;
	playedMs: number;
	score: number;
	// How far the screen shakes, in pixels, easing back to 0.
	shake: number;
	ship: IShip;
	shots: IShot[];
	spawnTimer: number;
	state: GameState;
	width: number;
}

interface ISizeRules {
	health: IRange;
	next: AsteroidSize | null;
	points: number;
	radius: number;
	speed: IRange;
	// Chance of spawning at this size.
	weight: number;
}

const SIZES: Readonly<Record<AsteroidSize, ISizeRules>> = {
	large: { health: { max: 6, min: 4 }, next: "medium", points: 20, radius: 46, speed: { max: 60, min: 25 }, weight: 0.5 },
	medium: { health: { max: 3, min: 2 }, next: "small", points: 50, radius: 28, speed: { max: 100, min: 45 }, weight: 0.3 },
	small: { health: { max: 1, min: 1 }, next: null, points: 100, radius: 15, speed: { max: 140, min: 70 }, weight: 0.2 },
};
const CHILDREN = 2;

export const SHIP_RADIUS = 14;
const TURN_SPEED = 3.6;
const THRUST = 320;
const BRAKE = 420;
const MAX_SPEED = 420;

// Screen shake, in pixels: very mild for each shot, modest for a hit. It eases off at SHAKE_DECAY pixels a second,
// so a shot's lasts a moment and a hit's about a third of a second.
const SHOT_SHAKE = 1.5;
const HIT_SHAKE = 7;
const SHAKE_DECAY = 20;

const SHOT_SPEED = 520;
const SHOT_LIFE = 1;
// Seconds between shots: three a second.
const SHOT_COOLDOWN = 1 / 3;
export const SHOT_RADIUS = 3.5;

export const INVULNERABLE_SECONDS = 3;
export const BLINK_SECONDS = 0.15;
const INITIAL_ASTEROIDS = 3;
// New asteroids appear at least this far from the ship.
const SAFE_DISTANCE = 160;
const HIT_FLASH = 0.08;

function between({ min, max }: IRange): number {
	return min + Math.random() * (max - min);
}

function wrap(value: number, size: number): number {
	return ((value % size) + size) % size;
}

// The shortest way from b to a on a field that wraps.
function wrappedDelta(a: number, b: number, size: number): number {
	const delta = wrap(a - b, size);
	return delta > size / 2 ? delta - size : delta;
}

function distance(game: IGame, a: { x: number; y: number }, b: { x: number; y: number }): number {
	return Math.hypot(wrappedDelta(a.x, b.x, game.width), wrappedDelta(a.y, b.y, game.height));
}

function makeAsteroid(game: IGame, size: AsteroidSize, x: number, y: number, heading: number, look: AsteroidLook): IAsteroid {
	const rules = SIZES[size];
	const speed = between(rules.speed) * game.options.speed;
	const corners = 9 + Math.floor(Math.random() * 4);
	return {
		angle: Math.random() * Math.PI * 2,
		depth: between({ max: 1, min: -1 }),
		health: Math.round(between(rules.health)),
		hitFlash: 0,
		look,
		radius: rules.radius,
		shape: Array.from({ length: corners }, () => between({ max: 1.05, min: 0.75 })),
		size,
		spin: between({ max: 1, min: -1 }),
		vx: Math.cos(heading) * speed,
		vy: Math.sin(heading) * speed,
		x,
		y,
	};
}

function randomSize(): AsteroidSize {
	let roll = Math.random();
	for (const size of Object.keys(SIZES) as AsteroidSize[]) {
		roll -= SIZES[size].weight;
		if (roll < 0) {
			return size;
		}
	}
	return "large";
}

// A new asteroid drifting in from an edge, heading roughly across the field.
function spawnAsteroid(game: IGame): void {
	let [x, y] = [0, 0];
	for (let tries = 0; tries < 10; tries++) {
		const along = Math.random() * 2 * (game.width + game.height);
		[x, y] = along < game.width ? [along, 0]
			: along < game.width * 2 ? [along - game.width, game.height]
				: along < game.width * 2 + game.height ? [0, along - game.width * 2]
					: [game.width, along - game.width * 2 - game.height];
		if (distance(game, { x, y }, game.ship) >= SAFE_DISTANCE) {
			break;
		}
	}
	const target = { x: game.width * between({ max: 0.7, min: 0.3 }), y: game.height * between({ max: 0.7, min: 0.3 }) };
	const heading = Math.atan2(target.y - y, target.x - x);
	game.asteroids.push(makeAsteroid(game, randomSize(), x, y, heading, game.options.pickLook()));
}

export function createGame(width: number, height: number, options: IGameOptions): IGame {
	const game: IGame = {
		asteroids: [],
		fireCooldown: 0,
		height,
		lives: options.lives === 0 ? Infinity : options.lives,
		options,
		playedMs: 0,
		score: 0,
		shake: 0,
		ship: { angle: -Math.PI / 2, invulnerable: 0, thrusting: false, vx: 0, vy: 0, x: width / 2, y: height / 2 },
		shots: [],
		spawnTimer: options.spawnSeconds,
		state: "playing",
		width,
	};
	for (let i = 0; i < Math.min(INITIAL_ASTEROIDS, options.maxAsteroids); i++) {
		spawnAsteroid(game);
	}
	return game;
}

// Keeps everything in place, as a fraction of the field, when the screen changes size.
export function resizeGame(game: IGame, width: number, height: number): void {
	if (width === game.width && height === game.height) {
		return;
	}
	for (const thing of [game.ship, ...game.asteroids, ...game.shots]) {
		thing.x = thing.x / game.width * width;
		thing.y = thing.y / game.height * height;
	}
	game.width = width;
	game.height = height;
}

function moveShip(game: IGame, dt: number, controls: IControls): void {
	const ship = game.ship;
	ship.angle += ((controls.right ? 1 : 0) - (controls.left ? 1 : 0)) * TURN_SPEED * dt;
	ship.thrusting = controls.thrust;
	if (controls.thrust) {
		ship.vx += Math.cos(ship.angle) * THRUST * dt;
		ship.vy += Math.sin(ship.angle) * THRUST * dt;
	}

	const speed = Math.hypot(ship.vx, ship.vy);
	const limit = controls.brake ? Math.max(0, speed - BRAKE * dt) : MAX_SPEED;
	if (speed > limit) {
		ship.vx *= limit / speed;
		ship.vy *= limit / speed;
	}
	ship.x = wrap(ship.x + ship.vx * dt, game.width);
	ship.y = wrap(ship.y + ship.vy * dt, game.height);
	ship.invulnerable = Math.max(0, ship.invulnerable - dt);

	game.fireCooldown -= dt;
	if (controls.fire && game.fireCooldown <= 0) {
		game.fireCooldown = SHOT_COOLDOWN;
		game.shake = Math.max(game.shake, SHOT_SHAKE);
		const [dx, dy] = [Math.cos(ship.angle), Math.sin(ship.angle)];
		game.shots.push({
			life: SHOT_LIFE,
			vx: ship.vx + dx * SHOT_SPEED,
			vy: ship.vy + dy * SHOT_SPEED,
			x: ship.x + dx * SHIP_RADIUS * 1.3,
			y: ship.y + dy * SHIP_RADIUS * 1.3,
		});
	}
}

// Takes one point of health, and breaks the asteroid into smaller ones once it has none left.
function damage(game: IGame, asteroid: IAsteroid): void {
	asteroid.health -= 1;
	asteroid.hitFlash = HIT_FLASH;
	if (asteroid.health > 0) {
		return;
	}

	const rules = SIZES[asteroid.size];
	game.score += rules.points;
	game.asteroids.splice(game.asteroids.indexOf(asteroid), 1);
	if (rules.next) {
		const start = Math.random() * Math.PI * 2;
		for (let i = 0; i < CHILDREN; i++) {
			const heading = start + i * Math.PI * 2 / CHILDREN;
			game.asteroids.push(makeAsteroid(game, rules.next, asteroid.x, asteroid.y, heading, asteroid.look));
		}
	}
}

export function stepGame(game: IGame, dt: number, controls: IControls): void {
	// Eases off even when paused or over, so the screen never stays shaken.
	game.shake = Math.max(0, game.shake - SHAKE_DECAY * dt);
	if (game.state !== "playing") {
		return;
	}
	game.playedMs += dt * 1000;
	moveShip(game, dt, controls);

	for (const asteroid of game.asteroids) {
		asteroid.x = wrap(asteroid.x + asteroid.vx * dt, game.width);
		asteroid.y = wrap(asteroid.y + asteroid.vy * dt, game.height);
		asteroid.angle += asteroid.spin * dt;
		asteroid.hitFlash = Math.max(0, asteroid.hitFlash - dt);
	}

	for (const shot of game.shots) {
		shot.x = wrap(shot.x + shot.vx * dt, game.width);
		shot.y = wrap(shot.y + shot.vy * dt, game.height);
		shot.life -= dt;
		const hit = game.asteroids.find((asteroid) => distance(game, shot, asteroid) < asteroid.radius + SHOT_RADIUS);
		if (hit) {
			shot.life = 0;
			damage(game, hit);
		}
	}
	game.shots = game.shots.filter((shot) => shot.life > 0);

	const ship = game.ship;
	if (!game.options.demo && ship.invulnerable === 0
		&& game.asteroids.some((asteroid) => distance(game, ship, asteroid) < asteroid.radius * 0.85 + SHIP_RADIUS * 0.8)) {
		ship.invulnerable = INVULNERABLE_SECONDS;
		game.shake = Math.max(game.shake, HIT_SHAKE);
		game.lives -= 1;
		if (game.lives <= 0) {
			game.state = "over";
		}
	}

	game.spawnTimer -= dt;
	if (game.asteroids.length === 0) {
		game.spawnTimer = Math.min(game.spawnTimer, 0.5);
	}
	if (game.spawnTimer <= 0) {
		game.spawnTimer = game.options.spawnSeconds;
		if (game.asteroids.length < game.options.maxAsteroids) {
			spawnAsteroid(game);
		}
	}
}
