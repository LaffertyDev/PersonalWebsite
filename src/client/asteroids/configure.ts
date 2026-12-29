// The Vision Asteroids settings page: colours, calibration, game options, a demo game and past sessions.

import { CalibrationTarget } from "../vision-common/calibration";
import { createColorPanel } from "../vision-common/colorPanel";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { onShownAgain } from "../vision-common/navigation";
import { drawGame, fitCanvas } from "./draw";
import { AsteroidColor, AsteroidLook, createGame, IControls, IGame, resizeGame, stepGame } from "./game";
import { DEFAULT_SETTINGS, depthSeparation, EXERCISE_URL, GAME_FIELDS, gameOptions, HISTORY_ACTIVITY, HISTORY_COLUMNS, IAsteroidSettings, loadSettings, NUMBER_FIELDS, sanitizeSettings, saveSettings } from "./settings";

// Longest step the demos take at once.
const MAX_STEP_SECONDS = 0.05;
const PREVIEW_ASPECT = 0.75;
// The demos turn half of each cycle and fire in short bursts.
const DEMO_TURN_MS = 2400;
const DEMO_FIRE_MS = 1200;
const DEMO_BURST_MS = 300;

const root = el("vb-root");
const form = el<HTMLFormElement>("as-form");
const previewWrap = el("as-preview");
const previewCanvas = el<HTMLCanvasElement>("as-preview-canvas");
const calibrationOverlay = el("vb-cal");

let settings: IAsteroidSettings = loadSettings();
let previewGame: IGame | null = null;
let calibrationGame: IGame | null = null;
let calibrationTarget: AsteroidColor = "colorA";
let lastFrame = performance.now();

const calibrationCanvas = document.createElement("canvas");
const colorPanel = createColorPanel({
	apply: (colors) => applySettings({ ...settings, ...colors }),
	colors: () => settings,
	defaults: DEFAULT_SETTINGS,
	drawPattern: drawCalibrationPattern,
	form,
	names: {
		colorA: { full: "the first eye's asteroids", short: "Color A asteroids" },
		colorB: { full: "the other eye's asteroids", short: "Color B asteroids" },
	},
	patternNoun: "asteroids",
	root,
});

function field(name: string): HTMLInputElement {
	return form.elements.namedItem(name) as HTMLInputElement;
}

function writeForm(values: IAsteroidSettings): void {
	for (const name of NUMBER_FIELDS) {
		field(name).value = String(values[name]);
	}
	field("touchControls").value = values.touchControls;
	field("depthMode").checked = values.depthMode;
}

function readForm(): IAsteroidSettings {
	const raw: Record<string, unknown> = { ...colorPanel.read(), depthMode: field("depthMode").checked, touchControls: field("touchControls").value };
	for (const name of NUMBER_FIELDS) {
		// A half-typed number shouldn't wipe the saved value.
		raw[name] = field(name).value === "" ? settings[name] : field(name).value;
	}
	return sanitizeSettings(raw);
}

function applySettings(next: IAsteroidSettings): void {
	// The demos restart so they show the new speed and numbers straight away.
	// Depth mode changes which asteroids appear, too.
	if (GAME_FIELDS.some((name) => next[name] !== settings[name]) || next.depthMode !== settings.depthMode) {
		previewGame = null;
		calibrationGame = null;
	}
	settings = next;
	saveSettings(settings);
	colorPanel.show(settings);
	field("depthSeparation").disabled = !settings.depthMode;
}

// The calibration screen runs a demo game where every asteroid is in the colour being hidden.
function drawCalibrationPattern(container: HTMLElement, target: CalibrationTarget): void {
	if (calibrationCanvas.parentElement !== container) {
		container.replaceChildren(calibrationCanvas);
	}
	if (target !== calibrationTarget) {
		calibrationTarget = target;
		calibrationGame = null;
	}
}

function demoControls(now: number): IControls {
	return {
		brake: false,
		fire: now % DEMO_FIRE_MS < DEMO_BURST_MS,
		left: false,
		right: now % DEMO_TURN_MS < DEMO_TURN_MS / 2,
		thrust: false,
	};
}

function runDemo(demo: IGame | null, target: HTMLCanvasElement, width: number, height: number,
	step: { dt: number; now: number }, separation: number | null, pickLook?: () => AsteroidLook): IGame | null {
	if (width <= 0 || height <= 0) {
		return demo;
	}
	const running = demo ?? createGame(width, height, gameOptions(settings, true, pickLook));
	resizeGame(running, width, height);
	stepGame(running, step.dt, demoControls(step.now));
	drawGame(fitCanvas(target, width, height), running, settings, separation);
	return running;
}

function frame(now: number): void {
	const step = { dt: Math.min(MAX_STEP_SECONDS, (now - lastFrame) / 1000), now };
	lastFrame = now;

	if (!calibrationOverlay.hidden) {
		const area = calibrationCanvas.parentElement;
		calibrationGame = runDemo(calibrationGame, calibrationCanvas, area?.clientWidth ?? 0, area?.clientHeight ?? 0, step,
			// Flat, since calibration shows one colour at a time.
			null, () => calibrationTarget);
	} else {
		const styles = getComputedStyle(previewWrap);
		const width = previewWrap.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
		previewGame = runDemo(previewGame, previewCanvas, width, Math.round(width * PREVIEW_ASPECT), step,
			depthSeparation(settings));
	}
	requestAnimationFrame(frame);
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
	requestAnimationFrame(frame);
}

init();
