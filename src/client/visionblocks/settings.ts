// Configuration for the vision therapy block game, persisted in localStorage.
//
// Colour roles:
//   A = the falling piece (seen by one eye)
//   B = blocks that have landed (seen by the other eye)
//   C = gridlines and on-screen text (pick something both eyes can see)
//   D = background

import { IColorSettings, sanitizeColors } from "../vision-common/color";
import { clampInt, clampNumber, IRange } from "../vision-common/numbers";
import { loadStoredObject, saveStored } from "../vision-common/storage";

export type TouchMode = "auto" | "on" | "off";

export interface IVisionSettings extends IColorSettings {
	cellSize: number;
	columns: number;
	gridWidth: number;
	rows: number;
	// Trade colours A and B back and forth during play, so each eye alternates between the two jobs.
	swapColors: boolean;
	// Each swap waits a random time between these two.
	swapMaxSeconds: number;
	swapMinSeconds: number;
	touchControls: TouchMode;
}

export const DEFAULT_SETTINGS: Readonly<IVisionSettings> = {
	cellSize: 30,
	colorA: "#ff0000",
	colorB: "#00ff00",
	colorC: "#505050",
	colorD: "#000000",
	columns: 10,
	gridWidth: 2,
	nativePrimaries: true,
	rows: 20,
	swapColors: true,
	swapMaxSeconds: 4,
	swapMinSeconds: 1,
	touchControls: "auto",
};

export const LIMITS: Readonly<Record<"cellSize" | "columns" | "gridWidth" | "rows" | "swapSeconds", IRange>> = {
	cellSize: { max: 100, min: 6 },
	columns: { max: 30, min: 4 },
	gridWidth: { max: 10, min: 0 },
	rows: { max: 40, min: 6 },
	swapSeconds: { max: 60, min: 1 },
};

const STORAGE_KEY = "visionblocks.settings.v1";

export function sanitizeSettings(raw: Partial<Record<keyof IVisionSettings, unknown>>): IVisionSettings {
	const swapMin = clampNumber(raw.swapMinSeconds, LIMITS.swapSeconds, DEFAULT_SETTINGS.swapMinSeconds);
	const swapMax = clampNumber(raw.swapMaxSeconds, LIMITS.swapSeconds, DEFAULT_SETTINGS.swapMaxSeconds);
	const touch = raw.touchControls;
	return {
		...sanitizeColors(raw, DEFAULT_SETTINGS),
		cellSize: clampInt(raw.cellSize, LIMITS.cellSize, DEFAULT_SETTINGS.cellSize),
		columns: clampInt(raw.columns, LIMITS.columns, DEFAULT_SETTINGS.columns),
		gridWidth: clampInt(raw.gridWidth, LIMITS.gridWidth, DEFAULT_SETTINGS.gridWidth),
		rows: clampInt(raw.rows, LIMITS.rows, DEFAULT_SETTINGS.rows),
		swapColors: raw.swapColors === undefined ? DEFAULT_SETTINGS.swapColors : raw.swapColors === true,
		swapMaxSeconds: Math.max(swapMin, swapMax),
		swapMinSeconds: swapMin,
		touchControls: touch === "on" || touch === "off" ? touch : "auto",
	};
}

export function loadSettings(): IVisionSettings {
	return sanitizeSettings(loadStoredObject(STORAGE_KEY));
}

export function saveSettings(settings: IVisionSettings): void {
	saveStored(STORAGE_KEY, JSON.stringify(settings));
}
