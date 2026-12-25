// Configuration for the random dot stereogram Hunt exercise, persisted in localStorage.
//
// Colour roles:
//   A = dots for one eye, B = dots for the other eye (a dot both eyes share is drawn in both)
//   C = unused (hidden from the form), D = background

import { IColorSettings, sanitizeColors } from "../vision-common/color";
import { clampInt, IRange } from "../vision-common/numbers";
import { loadStoredObject, saveStored } from "../vision-common/storage";
import { DOT_SIZE_LIMITS } from "../stereogram/settings";

export interface IHuntSettings extends IColorSettings {
	// The side of each square dot, in pixels.
	dotSize: number;
	// The circle's radius when the exercise starts, in pixels.
	radius: number;
	// How many dots colour A's copy of the circle starts right of colour B's, each way. 0 would hide it entirely.
	shift: number;
}

export const DEFAULT_SETTINGS: Readonly<IHuntSettings> = {
	colorA: "#ff0000",
	colorB: "#00ff00",
	colorC: "#808080",
	colorD: "#000000",
	dotSize: 4,
	nativePrimaries: true,
	radius: 100,
	shift: 4,
};

export const NUMBER_FIELDS = ["dotSize", "radius", "shift"] as const;

const LIMITS: Readonly<Record<typeof NUMBER_FIELDS[number], IRange>> = {
	dotSize: DOT_SIZE_LIMITS,
	radius: { max: 2000, min: 10 },
	shift: { max: 40, min: -40 },
};

const STORAGE_KEY = "stereohunt.settings.v1";

export function sanitizeSettings(raw: Partial<Record<keyof IHuntSettings, unknown>>): IHuntSettings {
	const number = (name: typeof NUMBER_FIELDS[number]) => clampInt(raw[name], LIMITS[name], DEFAULT_SETTINGS[name]);
	return {
		...sanitizeColors(raw, DEFAULT_SETTINGS),
		dotSize: number("dotSize"),
		radius: number("radius"),
		shift: number("shift"),
	};
}

export function loadSettings(): IHuntSettings {
	return sanitizeSettings(loadStoredObject(STORAGE_KEY));
}

export function saveSettings(settings: IHuntSettings): void {
	saveStored(STORAGE_KEY, JSON.stringify(settings));
}

export const SETTINGS_URL = "/vt/stereohunt/index.html";
export const EXERCISE_URL = "/vt/stereohunt/exercise.html";
export const HISTORY_ACTIVITY = "stereohunt";
export const HISTORY_COLUMNS = [
	{ key: "score", label: "Score" },
	{ key: "found", label: "Found" },
	{ key: "misses", label: "Misses" },
];
