// The Worth 4 dot settings page: colours, calibration, dot sizes, an example diamond and past sessions.

import { CalibrationTarget } from "../vision-common/calibration";
import { paintColor } from "../vision-common/color";
import { createColorPanel } from "../vision-common/colorPanel";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { onShownAgain } from "../vision-common/navigation";
import { diamondSize, drawDots, prepareCanvas } from "./dots";
import { DEFAULT_SETTINGS, EXERCISE_URL, HISTORY_ACTIVITY, HISTORY_COLUMNS, IDotSettings, loadSettings, NUMBER_FIELDS, sanitizeSettings, saveSettings } from "./settings";

const root = el("vb-root");
const form = el<HTMLFormElement>("w4-form");
const previewWrap = el("w4-preview");
const previewCanvas = el<HTMLCanvasElement>("w4-preview-canvas");
const previewNote = el("w4-preview-note");

let settings: IDotSettings = loadSettings();

const calibrationCanvas = document.createElement("canvas");
const colorPanel = createColorPanel({
	apply: (colors) => applySettings({ ...settings, ...colors }),
	colors: () => settings,
	defaults: DEFAULT_SETTINGS,
	drawPattern: drawCalibrationPattern,
	form,
	names: {
		colorA: { full: "the left, right and bottom dots", short: "Color A dots" },
		colorB: { full: "the top and bottom dots", short: "Color B dots" },
	},
	patternNoun: "dots",
	root,
});

function field(name: string): HTMLInputElement {
	return form.elements.namedItem(name) as HTMLInputElement;
}

function writeForm(values: IDotSettings): void {
	for (const name of NUMBER_FIELDS) {
		field(name).value = String(values[name]);
	}
}

function readForm(): IDotSettings {
	const raw: Record<string, unknown> = { ...colorPanel.read() };
	for (const name of NUMBER_FIELDS) {
		// A half-typed number shouldn't wipe the saved value.
		raw[name] = field(name).value === "" ? settings[name] : field(name).value;
	}
	return sanitizeSettings(raw);
}

function applySettings(next: IDotSettings): void {
	settings = next;
	saveSettings(settings);
	colorPanel.show(settings);
	renderPreview();
}

function renderPreview(): void {
	const styles = getComputedStyle(previewWrap);
	const available = previewWrap.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
	if (available <= 0) {
		return;
	}

	const { width, height } = diamondSize(settings);
	const scale = Math.min(1, available / width, Math.max(240, window.innerHeight * 0.75) / height);
	const context = prepareCanvas(previewCanvas, width * scale, height * scale);
	context.scale(scale, scale);
	context.translate(width / 2, height / 2);
	drawDots(context, settings, settings, 0);
	previewNote.textContent = scale < 1 ? `Shown at ${Math.round(scale * 100)}% to fit. Full size is ${width}×${height}px.` : `${width}×${height}px.`;
}

// A grid of solid dots in the colour being hidden.
function drawCalibrationPattern(container: HTMLElement, target: CalibrationTarget): void {
	if (!calibrationCanvas.isConnected) {
		container.append(calibrationCanvas);
	}

	const count = 4;
	const size = Math.min(container.clientWidth, container.clientHeight, 720);
	const context = prepareCanvas(calibrationCanvas, size, size);
	context.fillStyle = paintColor(settings[target], settings.nativePrimaries);
	const cell = size / count;
	for (let i = 0; i < count * count; i++) {
		context.beginPath();
		context.arc((i % count + 0.5) * cell, (Math.floor(i / count) + 0.5) * cell, cell * 0.35, 0, Math.PI * 2);
		context.fill();
	}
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
