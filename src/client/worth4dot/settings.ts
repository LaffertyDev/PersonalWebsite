// Configuration for the Worth 4 dot exercise, persisted in localStorage.
//
// Colour roles:
//   A = left, right and bottom dots, B = top and bottom dots
//   C = unused (hidden from the form), D = background

import { IColorSettings, sanitizeColors } from "../vision-common/color";
import { clampInt, IRange } from "../vision-common/numbers";
import { loadStoredObject, saveStored } from "../vision-common/storage";

export interface IDotGeometry {
	// Between the centres of the left and right dots.
	horizontalGap: number;
	// Thickness of each circle's line. 0 draws solid dots.
	lineWidth: number;
	radius: number;
	// Between the centres of the top and bottom dots.
	verticalGap: number;
}

export interface IDotSettings extends IColorSettings, IDotGeometry {
	// How far each colour moves per key press.
	step: number;
}

export const DEFAULT_SETTINGS: Readonly<IDotSettings> = {
	colorA: "#ff0000",
	colorB: "#00ff00",
	colorC: "#808080",
	colorD: "#000000",
	horizontalGap: 240,
	lineWidth: 0,
	nativePrimaries: true,
	radius: 40,
	step: 2,
	verticalGap: 240,
};

export const NUMBER_FIELDS = ["radius", "lineWidth", "horizontalGap", "verticalGap", "step"] as const;

const LIMITS: Readonly<Record<typeof NUMBER_FIELDS[number], IRange>> = {
	horizontalGap: { max: 2000, min: 0 },
	lineWidth: { max: 300, min: 0 },
	radius: { max: 300, min: 2 },
	step: { max: 100, min: 1 },
	verticalGap: { max: 2000, min: 0 },
};

const STORAGE_KEY = "worth4dot.settings.v1";

export function sanitizeSettings(raw: Partial<Record<keyof IDotSettings, unknown>>): IDotSettings {
	const size = (name: typeof NUMBER_FIELDS[number]) => clampInt(raw[name], LIMITS[name], DEFAULT_SETTINGS[name]);
	return {
		...sanitizeColors(raw, DEFAULT_SETTINGS),
		horizontalGap: size("horizontalGap"),
		lineWidth: size("lineWidth"),
		radius: size("radius"),
		step: size("step"),
		verticalGap: size("verticalGap"),
	};
}

export function loadSettings(): IDotSettings {
	return sanitizeSettings(loadStoredObject(STORAGE_KEY));
}

export function saveSettings(settings: IDotSettings): void {
	saveStored(STORAGE_KEY, JSON.stringify(settings));
}

export const SETTINGS_URL = "/vt/worth4dot/index.html";
export const EXERCISE_URL = "/vt/worth4dot/exercise.html";
export const HISTORY_ACTIVITY = "worth4dot";
export const HISTORY_COLUMNS = [
	{ key: "furthestLeft", label: "Furthest left" },
	{ key: "furthestRight", label: "Furthest right" },
];
