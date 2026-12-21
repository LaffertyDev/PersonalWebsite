import { CalibrationTarget } from "../vision-common/calibration";
import { createColorPanel } from "../vision-common/colorPanel";
import { paintColor } from "../vision-common/color";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { diamondSize, drawDots, prepareCanvas } from "./dots";
import { DEFAULT_SETTINGS, IDotSettings, loadSettings, NUMBER_FIELDS, sanitizeSettings, saveSettings } from "./settings";

// Held touch buttons wait, then repeat, like a held key.
const REPEAT_DELAY_MS = 350;
const REPEAT_MS = 50;

const root = el("vb-root");
const form = el<HTMLFormElement>("w4-form");
const previewWrap = el("w4-preview");
const previewCanvas = el<HTMLCanvasElement>("w4-preview-canvas");
const previewNote = el("w4-preview-note");
const playScreen = el("w4-play");
const stage = el("w4-stage");
const stageCanvas = el<HTMLCanvasElement>("w4-canvas");

let settings: IDotSettings = loadSettings();
// Colour A's distance from the centre in pixels, negative to the left. Colour B is always the mirror image.
let offset = 0;
// The furthest colour A went each way this session.
let furthestLeft = 0;
let furthestRight = 0;

const history = new SessionHistory("worth4dot", [
	{ key: "furthestLeft", label: "Furthest left" },
	{ key: "furthestRight", label: "Furthest right" },
]);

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

// ---------- Configure screen ----------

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

// ---------- Exercise ----------

function signed(value: number): string {
	return value === 0 ? "0" : value > 0 ? `+${value}` : `−${-value}`;
}

function render(): void {
	if (playScreen.hidden) {
		return;
	}

	const [width, height] = [stage.clientWidth, stage.clientHeight];
	const context = prepareCanvas(stageCanvas, width, height);
	context.translate(width / 2, height / 2);
	drawDots(context, settings, settings, offset);
	el("w4-offset-a").textContent = signed(offset);
	el("w4-offset-b").textContent = signed(-offset);
}

function moveTo(next: number): void {
	// Stops while at least half the diamond is still on screen.
	const limit = Math.floor(stage.clientWidth / 2);
	offset = Math.min(limit, Math.max(-limit, next));
	if (!playScreen.hidden) {
		furthestLeft = Math.min(furthestLeft, offset);
		furthestRight = Math.max(furthestRight, offset);
	}
	render();
}

function start(): void {
	applySettings(readForm());
	writeForm(settings);
	playScreen.hidden = false;
	document.documentElement.classList.add("vb-playing");
	playScreen.focus();
	moveTo(0);
	furthestLeft = 0;
	furthestRight = 0;
	const startedAt = performance.now();
	history.begin(() => ({
		durationMs: performance.now() - startedAt,
		stats: { furthestLeft: signed(furthestLeft), furthestRight: signed(furthestRight) },
	}));
}

function exit(): void {
	history.end();
	playScreen.hidden = true;
	document.documentElement.classList.remove("vb-playing");
	renderPreview();
}

// ---------- Wiring ----------

function wireMoveButton(button: HTMLButtonElement, direction: 1 | -1): void {
	let timer = 0;
	const release = () => window.clearTimeout(timer);
	const repeat = () => {
		moveTo(offset + direction * settings.step);
		timer = window.setTimeout(repeat, REPEAT_MS);
	};

	button.addEventListener("pointerdown", (event) => {
		event.preventDefault();
		button.setPointerCapture(event.pointerId);
		release();
		moveTo(offset + direction * settings.step);
		timer = window.setTimeout(repeat, REPEAT_DELAY_MS);
	});
	button.addEventListener("pointerup", release);
	button.addEventListener("pointercancel", release);
	button.addEventListener("lostpointercapture", release);
	button.addEventListener("contextmenu", (event) => event.preventDefault());
}

function wire(): void {
	form.addEventListener("input", () => applySettings(readForm()));
	form.addEventListener("change", () => writeForm(settings));
	form.addEventListener("submit", (event) => {
		event.preventDefault();
		start();
	});
	el("vb-reset").addEventListener("click", () => {
		writeForm(DEFAULT_SETTINGS);
		applySettings({ ...DEFAULT_SETTINGS });
	});

	// Holding an arrow key keeps moving, using the keyboard's own repeat.
	window.addEventListener("keydown", (event) => {
		if (playScreen.hidden || event.metaKey || event.ctrlKey || event.altKey) {
			return;
		}
		if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
			event.preventDefault();
			moveTo(offset + (event.code === "ArrowLeft" ? -settings.step : settings.step));
		} else if (event.code === "Escape") {
			exit();
		}
	});
	wireMoveButton(el("w4-left"), -1);
	wireMoveButton(el("w4-right"), 1);
	el("w4-center").addEventListener("click", () => moveTo(0));
	el("w4-configure").addEventListener("click", exit);

	new ResizeObserver(() => moveTo(offset)).observe(stage);
	new ResizeObserver(() => renderPreview()).observe(previewWrap);
}

writeForm(settings);
applySettings(settings);
wire();
