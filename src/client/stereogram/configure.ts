// The random dot stereogram settings page: colours, calibration, dot and circle sizes, an example and past sessions.

import { CalibrationTarget } from "../vision-common/calibration";
import { parseHex } from "../vision-common/color";
import { createColorPanel } from "../vision-common/colorPanel";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { onShownAgain } from "../vision-common/navigation";
import { DEFAULT_SETTINGS, EXERCISE_URL, HISTORY_ACTIVITY, HISTORY_COLUMNS, IStereogramSettings, loadSettings, NUMBER_FIELDS, sanitizeSettings, saveSettings } from "./settings";
import { DotField, paintDots, Stereogram } from "./stereogram";

// How far apart the example's two copies of the circle are, in dots each way, so the depth shows.
const PREVIEW_SHIFT = 3;

const root = el("vb-root");
const form = el<HTMLFormElement>("sg-form");
const previewWrap = el("sg-preview");
const previewCanvas = el<HTMLCanvasElement>("sg-preview-canvas");

let settings: IStereogramSettings = loadSettings();
const preview = new Stereogram();

const calibrationCanvas = document.createElement("canvas");
let calibrationDots: DotField | null = null;
const colorPanel = createColorPanel({
	apply: (colors) => applySettings({ ...settings, ...colors }),
	colors: () => settings,
	defaults: DEFAULT_SETTINGS,
	drawPattern: drawCalibrationPattern,
	form,
	names: {
		colorA: { full: "the first eye's dots", short: "Color A dots" },
		colorB: { full: "the other eye's dots", short: "Color B dots" },
	},
	patternNoun: "dots",
	root,
});

function field(name: string): HTMLInputElement {
	return form.elements.namedItem(name) as HTMLInputElement;
}

function writeForm(values: IStereogramSettings): void {
	for (const name of NUMBER_FIELDS) {
		field(name).value = String(values[name]);
	}
}

function readForm(): IStereogramSettings {
	const raw: Record<string, unknown> = { ...colorPanel.read() };
	for (const name of NUMBER_FIELDS) {
		// A half-typed number shouldn't wipe the saved value.
		raw[name] = field(name).value === "" ? settings[name] : field(name).value;
	}
	return sanitizeSettings(raw);
}

function applySettings(next: IStereogramSettings): void {
	settings = next;
	saveSettings(settings);
	colorPanel.show(settings);
	renderPreview();
}

function renderPreview(): void {
	const styles = getComputedStyle(previewWrap);
	const width = previewWrap.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
	if (width <= 0) {
		return;
	}
	const height = Math.round(Math.min(width * 0.75, Math.max(240, window.innerHeight * 0.6)));
	// The circle as it will start, made smaller only if it wouldn't fit.
	const radius = Math.max(settings.dotSize * 2, Math.min(settings.radius, height / 2, width / 2 - PREVIEW_SHIFT * settings.dotSize));
	preview.draw(previewCanvas, width, height, settings.dotSize, { radius, shift: PREVIEW_SHIFT }, settings);
}

// Random dots in the colour being hidden, at the chosen dot size.
function drawCalibrationPattern(container: HTMLElement, target: CalibrationTarget): void {
	if (!calibrationCanvas.isConnected) {
		container.append(calibrationCanvas);
	}
	const size = Math.min(container.clientWidth, container.clientHeight, 720);
	const count = Math.ceil(size / settings.dotSize);
	if (calibrationDots?.columns !== count) {
		calibrationDots = new DotField(count, count);
	}
	const dots = calibrationDots;
	const color = parseHex(settings[target]);
	paintDots(calibrationCanvas, size, size, settings.dotSize, settings.nativePrimaries, count, count,
		(column, row) => dots.at(column, row) ? color : null);
}

function init(): void {
	writeForm(settings);
	applySettings(settings);
	new SessionHistory(HISTORY_ACTIVITY, HISTORY_COLUMNS);

	form.addEventListener("input", () => applySettings(readForm()));
	form.addEventListener("change", () => writeForm(settings));
	form.addEventListener("submit", (event) => {
		event.preventDefault();
		applySettings(readForm());
		window.location.assign(EXERCISE_URL);
	});
	el("vb-reset").addEventListener("click", () => {
		writeForm(DEFAULT_SETTINGS);
		applySettings({ ...DEFAULT_SETTINGS });
	});
	// Shown again from Back or Forward. Reloading, rather than refreshing the form in place, matters: Firefox
	// empties autocomplete="off" fields as it restores a page, and the page could also save stale settings.
	onShownAgain(() => window.location.reload());
	new ResizeObserver(() => renderPreview()).observe(previewWrap);
}

init();
