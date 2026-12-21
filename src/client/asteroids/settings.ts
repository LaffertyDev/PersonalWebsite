// Configuration for Vision Asteroids, persisted in localStorage.
//
// Colour roles:
//   A and B = the asteroids, half each, so each eye sees only its own half
//   C = the ship and shots, seen by both eyes
//   D = background

import { IColorSettings, sanitizeColors } from "../vision-common/color";
import { AsteroidColor, IGameOptions } from "./game";
import { clampInt, IRange } from "../vision-common/numbers";
import { loadStoredObject, saveStored } from "../vision-common/storage";

export type TouchMode = "auto" | "on" | "off";

export interface IAsteroidSettings extends IColorSettings {
	// Asteroid speed as a percentage of normal.
	asteroidSpeed: number;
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
	lives: 3,
	maxAsteroids: 10,
	nativePrimaries: true,
	spawnSeconds: 3,
	touchControls: "auto",
};

export const NUMBER_FIELDS = ["lives", "asteroidSpeed", "spawnSeconds", "maxAsteroids"] as const;

const LIMITS: Readonly<Record<typeof NUMBER_FIELDS[number], IRange>> = {
	asteroidSpeed: { max: 300, min: 25 },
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

// The demos stay busy without crowding a small preview.
const DEMO_MAX_ASTEROIDS = 8;
const DEMO_SPAWN_SECONDS = 2;

function randomColor(): AsteroidColor {
	return Math.random() < 0.5 ? "colorA" : "colorB";
}

export function gameOptions(settings: IAsteroidSettings, demo: boolean, pickColor: () => AsteroidColor = randomColor): IGameOptions {
	return {
		demo,
		lives: settings.lives,
		maxAsteroids: demo ? Math.min(settings.maxAsteroids, DEMO_MAX_ASTEROIDS) : settings.maxAsteroids,
		pickColor,
		spawnSeconds: demo ? Math.min(settings.spawnSeconds, DEMO_SPAWN_SECONDS) : settings.spawnSeconds,
		speed: settings.asteroidSpeed / 100,
	};
}
