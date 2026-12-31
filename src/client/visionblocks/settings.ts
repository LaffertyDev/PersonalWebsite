// Configuration for the vision therapy block game, persisted in localStorage.
//
// Colour roles:
//   A = the falling piece, B = blocks that have landed. With rememberColors on, each piece is instead randomly
//       A or B and keeps that colour after it lands.
//   C = gridlines (pick something both eyes can see)
//   D = background

import { IColorSettings, sanitizeColors } from "../vision-common/color";
import { clampInt, clampNumber, IRange } from "../vision-common/numbers";
import { loadStoredObject, saveStored } from "../vision-common/storage";

export type TouchMode = "auto" | "on" | "off";

export interface IVisionSettings extends IColorSettings {
	cellSize: number;
	columns: number;
	gridWidth: number;
	// Markers round the board's edges that line up with the falling piece, seen by both eyes.
	guides: boolean;
	// Each piece is randomly A or B and keeps that colour when it lands, instead of landed blocks all being B.
	rememberColors: boolean;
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
	guides: false,
	nativePrimaries: true,
	rememberColors: false,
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
		guides: raw.guides === true,
		rememberColors: raw.rememberColors === true,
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

export const SETTINGS_URL = "/vt/visionblocks/index.html";
export const EXERCISE_URL = "/vt/visionblocks/exercise.html";
export const HISTORY_ACTIVITY = "visionblocks";
export const HISTORY_COLUMNS = [{ key: "score", label: "Score" }];
