// Configuration for Vision Asteroids, persisted in localStorage.
//
// Colour roles:
//   A and B = the asteroids, half each, so each eye sees only its own half
//   C = the ship and shots, seen by both eyes
//   D = background
// In depth mode, everything is drawn in both A and B instead, set apart so it's seen in depth (see draw.ts).

import { IColorSettings, sanitizeColors } from "../vision-common/color";
import { AsteroidLook, IGameOptions } from "./game";
import { clampInt, IRange } from "../vision-common/numbers";
import { loadStoredObject, saveStored } from "../vision-common/storage";

export type TouchMode = "auto" | "on" | "off";

export interface IAsteroidSettings extends IColorSettings {
	// Asteroid speed as a percentage of normal.
	asteroidSpeed: number;
	// Draw everything in depth, as a red/green pair for the eyes to fuse.
	depthMode: boolean;
	// The most each pair is set apart in depth mode, in pixels. Each asteroid in depth gets its own amount up to this,
	// toward or away; the ship always gets all of it, toward.
	depthSeparation: number;
	// 0 means unlimited.
	lives: number;
	maxAsteroids: number;
	spawnSeconds: number;
	touchControls: TouchMode;
}

export const DEFAULT_SETTINGS: Readonly<IAsteroidSettings> = {
	asteroidSpeed: 100,
	colorA: "#ff0000",
	colorB: "#00ff00",
	colorC: "#cccccc",
	colorD: "#000000",
	depthMode: false,
	depthSeparation: 10,
	lives: 3,
	maxAsteroids: 10,
	nativePrimaries: true,
	spawnSeconds: 3,
	touchControls: "auto",
};

// The fields that change the game itself, rather than how it's drawn.
export const GAME_FIELDS = ["lives", "asteroidSpeed", "spawnSeconds", "maxAsteroids"] as const;
export const NUMBER_FIELDS = [...GAME_FIELDS, "depthSeparation"] as const;

const LIMITS: Readonly<Record<typeof NUMBER_FIELDS[number], IRange>> = {
	asteroidSpeed: { max: 300, min: 25 },
	depthSeparation: { max: 100, min: 1 },
	lives: { max: 99, min: 0 },
	maxAsteroids: { max: 40, min: 1 },
	spawnSeconds: { max: 30, min: 1 },
};

const STORAGE_KEY = "asteroids.settings.v1";

export function sanitizeSettings(raw: Partial<Record<keyof IAsteroidSettings, unknown>>): IAsteroidSettings {
	const number = (name: typeof NUMBER_FIELDS[number]) => clampInt(raw[name], LIMITS[name], DEFAULT_SETTINGS[name]);
	const touch = raw.touchControls;
	return {
		...sanitizeColors(raw, DEFAULT_SETTINGS),
		asteroidSpeed: number("asteroidSpeed"),
		depthMode: raw.depthMode === true,
		depthSeparation: number("depthSeparation"),
		lives: number("lives"),
		maxAsteroids: number("maxAsteroids"),
		spawnSeconds: number("spawnSeconds"),
		touchControls: touch === "on" || touch === "off" ? touch : "auto",
	};
}

export function loadSettings(): IAsteroidSettings {
	return sanitizeSettings(loadStoredObject(STORAGE_KEY));
}

export function saveSettings(settings: IAsteroidSettings): void {
	saveStored(STORAGE_KEY, JSON.stringify(settings));
}

export const SETTINGS_URL = "/vt/asteroids/index.html";
export const EXERCISE_URL = "/vt/asteroids/exercise.html";
export const HISTORY_ACTIVITY = "asteroids";
export const HISTORY_COLUMNS = [{ key: "score", label: "Score" }];

// The separation to draw with, or null to draw flat.
export function depthSeparation(settings: IAsteroidSettings): number | null {
	return settings.depthMode ? settings.depthSeparation : null;
}

// The demos stay busy without crowding a small preview.
const DEMO_MAX_ASTEROIDS = 8;
const DEMO_SPAWN_SECONDS = 2;

// Flat, half are colour A and half colour B. In depth mode, a third are each of colour A, colour B and in depth.
export function randomLook(settings: IAsteroidSettings): AsteroidLook {
	const roll = Math.random() * (settings.depthMode ? 3 : 2);
	return roll < 1 ? "colorA" : roll < 2 ? "colorB" : "depth";
}

export function gameOptions(settings: IAsteroidSettings, demo: boolean, pickLook = () => randomLook(settings)): IGameOptions {
	return {
		demo,
		lives: settings.lives,
		maxAsteroids: demo ? Math.min(settings.maxAsteroids, DEMO_MAX_ASTEROIDS) : settings.maxAsteroids,
		pickLook,
		spawnSeconds: demo ? Math.min(settings.spawnSeconds, DEMO_SPAWN_SECONDS) : settings.spawnSeconds,
		speed: settings.asteroidSpeed / 100,
	};
}
