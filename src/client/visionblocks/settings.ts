// Configuration for the vision therapy block game, persisted in localStorage.
//
// Colour roles:
//   A = the falling piece (seen by one eye)
//   B = blocks that have landed (seen by the other eye)
//   C = gridlines and on-screen text (pick something both eyes can see)
//   D = background

import { toHex } from "./color";

export type TouchMode = "auto" | "on" | "off";

export interface IVisionSettings {
	cellSize: number;
	colorA: string;
	colorB: string;
	colorC: string;
	colorD: string;
	columns: number;
	gridWidth: number;
	nativePrimaries: boolean;
	rows: number;
	touchControls: TouchMode;
}

export interface IRange {
	max: number;
	min: number;
}

export const DEFAULT_SETTINGS: Readonly<IVisionSettings> = {
	cellSize: 30,
	colorA: "#ff0000",
	colorB: "#00ff00",
	colorC: "#505050",
	colorD: "#000000",
	columns: 10,
	gridWidth: 1,
	nativePrimaries: true,
	rows: 20,
	touchControls: "auto",
};

export const LIMITS: Readonly<Record<"cellSize" | "columns" | "gridWidth" | "rows", IRange>> = {
	cellSize: { max: 100, min: 6 },
	columns: { max: 30, min: 4 },
	gridWidth: { max: 10, min: 0 },
	rows: { max: 40, min: 6 },
};

const STORAGE_KEY = "visionblocks.settings.v1";
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function clampInt(value: unknown, range: IRange, fallback: number): number {
	const parsed = typeof value === "number" ? value : Number.parseInt(String(value), 10);
	if (!Number.isFinite(parsed)) {
		return fallback;
	}

	return Math.min(range.max, Math.max(range.min, Math.round(parsed)));
}

function color(value: unknown, fallback: string): string {
	return typeof value === "string" && HEX_COLOR.test(value) ? value.toLowerCase() : fallback;
}

// Accepts what people tend to type: "#ff8800", "ff8800", "#f80", "255, 136, 0" or "rgb(255 136 0)".
export function parseColorText(text: string): string | null {
	const value = text.trim().toLowerCase();

	const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value);
	if (hex) {
		const digits = hex[1].length === 3 ? [...hex[1]].map((d) => d + d).join("") : hex[1];
		return `#${digits}`;
	}

	const rgb = /^(?:rgb\s*\(\s*)?(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*\)?$/.exec(value);
	if (rgb) {
		const channels = rgb.slice(1, 4).map((c) => Number.parseInt(c, 10));
		if (channels.every((c) => c <= 255)) {
			return toHex(channels);
		}
	}

	return null;
}

export function sanitizeSettings(raw: Partial<Record<keyof IVisionSettings, unknown>>): IVisionSettings {
	const touch = raw.touchControls;
	return {
		cellSize: clampInt(raw.cellSize, LIMITS.cellSize, DEFAULT_SETTINGS.cellSize),
		colorA: color(raw.colorA, DEFAULT_SETTINGS.colorA),
		colorB: color(raw.colorB, DEFAULT_SETTINGS.colorB),
		colorC: color(raw.colorC, DEFAULT_SETTINGS.colorC),
		colorD: color(raw.colorD, DEFAULT_SETTINGS.colorD),
		columns: clampInt(raw.columns, LIMITS.columns, DEFAULT_SETTINGS.columns),
		gridWidth: clampInt(raw.gridWidth, LIMITS.gridWidth, DEFAULT_SETTINGS.gridWidth),
		nativePrimaries: raw.nativePrimaries === undefined ? DEFAULT_SETTINGS.nativePrimaries : raw.nativePrimaries === true,
		rows: clampInt(raw.rows, LIMITS.rows, DEFAULT_SETTINGS.rows),
		touchControls: touch === "on" || touch === "off" ? touch : "auto",
	};
}

export function loadSettings(): IVisionSettings {
	try {
		const stored = window.localStorage.getItem(STORAGE_KEY);
		if (stored) {
			return sanitizeSettings(JSON.parse(stored));
		}
	} catch {
		// Storage unavailable (private mode) or corrupt: fall through to defaults.
	}

	return { ...DEFAULT_SETTINGS };
}

export function saveSettings(settings: IVisionSettings): void {
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
	} catch {
		// Losing settings is acceptable; the game still works.
	}
}
