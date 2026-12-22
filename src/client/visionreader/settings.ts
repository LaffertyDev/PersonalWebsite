// Configuration for the two-eye reading activity, persisted in localStorage.
//
// Colour roles:
//   A = words only one eye sees, B = words only the other eye sees
//   C = normal text (both eyes), D = background

import { IColorSettings, sanitizeColors } from "../vision-common/color";
import { clampInt, clampNumber, IRange } from "../vision-common/numbers";
import { loadStored, loadStoredObject, saveStored } from "../vision-common/storage";

export type FontChoice = "serif" | "sans";

// The user's own text, or the number of a Federalist paper.
export const OWN_TEXT = "own";

export interface IReaderSettings extends IColorSettings {
	// Thicker strokes look brighter without leaking any more light to the other eye.
	bold: boolean;
	// Percentage of words drawn in colour A or B rather than normal text.
	coloredShare: number;
	font: FontChoice;
	fontSize: number;
	lineHeight: number;
	// Brightness of normal text as a percentage of colours A and B combined.
	normalLevel: number;
	source: string;
}

export const DEFAULT_SETTINGS: Readonly<IReaderSettings> = {
	bold: true,
	colorA: "#ff0000",
	colorB: "#00ff00",
	// Colours A and B combined, at 60%: both eyes see it, so at full strength it outshines the coloured words.
	colorC: "#999900",
	colorD: "#000000",
	coloredShare: 50,
	font: "sans",
	fontSize: 28,
	lineHeight: 1.6,
	nativePrimaries: true,
	normalLevel: 60,
	source: OWN_TEXT,
};

const LIMITS: Readonly<Record<"coloredShare" | "fontSize" | "lineHeight" | "normalLevel", IRange>> = {
	coloredShare: { max: 100, min: 0 },
	fontSize: { max: 96, min: 10 },
	lineHeight: { max: 3, min: 1 },
	normalLevel: { max: 100, min: 10 },
};

const SETTINGS_KEY = "visionreader.settings.v1";
const OWN_TEXT_KEY = "visionreader.owntext.v1";

export function sanitizeSettings(raw: Partial<Record<keyof IReaderSettings, unknown>>): IReaderSettings {
	return {
		...sanitizeColors(raw, DEFAULT_SETTINGS),
		bold: raw.bold === undefined ? DEFAULT_SETTINGS.bold : raw.bold === true,
		coloredShare: clampInt(raw.coloredShare, LIMITS.coloredShare, DEFAULT_SETTINGS.coloredShare),
		font: raw.font === "serif" ? "serif" : "sans",
		fontSize: clampInt(raw.fontSize, LIMITS.fontSize, DEFAULT_SETTINGS.fontSize),
		lineHeight: clampNumber(raw.lineHeight, LIMITS.lineHeight, DEFAULT_SETTINGS.lineHeight),
		normalLevel: clampInt(raw.normalLevel, LIMITS.normalLevel, DEFAULT_SETTINGS.normalLevel),
		source: typeof raw.source === "string" && /^\d+$/.test(raw.source) ? raw.source : OWN_TEXT,
	};
}

export function loadSettings(): IReaderSettings {
	return sanitizeSettings(loadStoredObject(SETTINGS_KEY));
}

export function saveSettings(settings: IReaderSettings): void {
	saveStored(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadOwnText(): string {
	return loadStored(OWN_TEXT_KEY) ?? "";
}

export function saveOwnText(text: string): void {
	saveStored(OWN_TEXT_KEY, text);
}

export const SETTINGS_URL = "/vt/visionreader/index.html";
export const EXERCISE_URL = "/vt/visionreader/exercise.html";
export const HISTORY_ACTIVITY = "visionreader";
export const HISTORY_COLUMNS = [{ key: "lines", label: "Lines read" }, { key: "text", label: "Text" }];

// Sets the text size, spacing, font and weight as CSS variables for the reading styles.
export function applyTextStyle(root: HTMLElement, settings: IReaderSettings): void {
	root.style.setProperty("--vr-size", `${settings.fontSize}px`);
	root.style.setProperty("--vr-line", String(settings.lineHeight));
	root.style.setProperty("--vr-font", settings.font === "sans" ? "Arial, Helvetica, sans-serif" : "Georgia, 'Times New Roman', serif");
	root.style.setProperty("--vr-weight", settings.bold ? "bold" : "normal");
}
