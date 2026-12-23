// Configuration for the random dot stereogram exercise, persisted in localStorage.
//
// Colour roles:
//   A = dots for one eye, B = dots for the other eye (a dot both eyes share is drawn in both)
//   C = unused (hidden from the form), D = background

import { IColorSettings, sanitizeColors } from "../vision-common/color";
import { clampInt, IRange } from "../vision-common/numbers";
import { loadStoredObject, saveStored } from "../vision-common/storage";

export interface IStereogramSettings extends IColorSettings {
	// The side of each square dot, in pixels.
	dotSize: number;
	// The circle's radius when the exercise starts, in pixels.
	radius: number;
}

export const DEFAULT_SETTINGS: Readonly<IStereogramSettings> = {
	colorA: "#ff0000",
	colorB: "#00ff00",
	colorC: "#808080",
	colorD: "#000000",
	dotSize: 4,
	nativePrimaries: true,
	radius: 150,
};

export const DOT_SIZE_LIMITS: Readonly<IRange> = { max: 40, min: 1 };

export const NUMBER_FIELDS = ["dotSize", "radius"] as const;

const LIMITS: Readonly<Record<typeof NUMBER_FIELDS[number], IRange>> = {
	dotSize: DOT_SIZE_LIMITS,
	radius: { max: 2000, min: 10 },
};

const STORAGE_KEY = "stereogram.settings.v1";

export function sanitizeSettings(raw: Partial<Record<keyof IStereogramSettings, unknown>>): IStereogramSettings {
	return {
		...sanitizeColors(raw, DEFAULT_SETTINGS),
		dotSize: clampInt(raw.dotSize, LIMITS.dotSize, DEFAULT_SETTINGS.dotSize),
		radius: clampInt(raw.radius, LIMITS.radius, DEFAULT_SETTINGS.radius),
	};
}

export function loadSettings(): IStereogramSettings {
	return sanitizeSettings(loadStoredObject(STORAGE_KEY));
}

export function saveSettings(settings: IStereogramSettings): void {
	saveStored(STORAGE_KEY, JSON.stringify(settings));
}

export const SETTINGS_URL = "/vt/stereogram/index.html";
export const EXERCISE_URL = "/vt/stereogram/exercise.html";
export const HISTORY_ACTIVITY = "stereogram";
export const HISTORY_COLUMNS = [
	{ key: "furthestLeft", label: "Furthest left" },
	{ key: "furthestRight", label: "Furthest right" },
];
