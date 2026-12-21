import { CalibrationTarget } from "../vision-common/calibration";
import { createColorPanel } from "../vision-common/colorPanel";
import { el } from "../vision-common/dom";
import { GamepadPoller, InputHub, wireTouchButtons } from "../vision-common/input";
import { SessionHistory } from "../vision-common/history";
import { formatDuration } from "../vision-common/timer";
import { drawGame, fitCanvas } from "./draw";
import { AsteroidColor, createGame, IControls, IGame, IGameOptions, resizeGame, stepGame } from "./game";
import { Action, KEY_BINDINGS, readPad } from "./input";
import { DEFAULT_SETTINGS, IAsteroidSettings, loadSettings, NUMBER_FIELDS, sanitizeSettings, saveSettings } from "./settings";

// Longest step the game takes at once, so a slow frame can't move things through each other.
const MAX_STEP_SECONDS = 0.05;
const PREVIEW_ASPECT = 0.75;
// The demos turn half of each cycle and fire in short bursts.
const DEMO_TURN_MS = 2400;
const DEMO_FIRE_MS = 1200;
const DEMO_BURST_MS = 300;
// The demos stay busy without crowding a small preview.
const DEMO_MAX_ASTEROIDS = 8;
const DEMO_SPAWN_SECONDS = 2;

const root = el("vb-root");
const form = el<HTMLFormElement>("as-form");
const previewWrap = el("as-preview");
const previewCanvas = el<HTMLCanvasElement>("as-preview-canvas");
const playScreen = el("as-play");
const stage = el("as-stage");
const canvas = el<HTMLCanvasElement>("as-canvas");
const calibrationOverlay = el("vb-cal");
const statusBox = el("as-status");
const statusText = el("as-status-text");
const statusDetail = el("as-status-detail");
const statusButton = el<HTMLButtonElement>("as-status-btn");
const pauseButton = el<HTMLButtonElement>("as-btn-pause");
const touchPad = el("as-touch");

let settings: IAsteroidSettings = loadSettings();
let game: IGame | null = null;
let previewGame: IGame | null = null;
let calibrationGame: IGame | null = null;
let calibrationTarget: AsteroidColor = "colorA";
let hudText = "";
let lastFrame = performance.now();

const calibrationCanvas = document.createElement("canvas");
const input = new InputHub<Action>(handleAction);
const gamepads = new GamepadPoller(input, readPad);
const history = new SessionHistory("asteroids", [{ key: "score", label: "Score" }]);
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

function randomColor(): AsteroidColor {
	return Math.random() < 0.5 ? "colorA" : "colorB";
}

function gameOptions(demo: boolean, pickColor: () => AsteroidColor = randomColor): IGameOptions {
	return {
		demo,
		lives: settings.lives,
		maxAsteroids: demo ? Math.min(settings.maxAsteroids, DEMO_MAX_ASTEROIDS) : settings.maxAsteroids,
		pickColor,
		spawnSeconds: demo ? Math.min(settings.spawnSeconds, DEMO_SPAWN_SECONDS) : settings.spawnSeconds,
		speed: settings.asteroidSpeed / 100,
	};
}

// ---------- Configure screen ----------

function writeForm(values: IAsteroidSettings): void {
	for (const name of NUMBER_FIELDS) {
		field(name).value = String(values[name]);
	}
	field("touchControls").value = values.touchControls;
}

function readForm(): IAsteroidSettings {
	const raw: Record<string, unknown> = { ...colorPanel.read(), touchControls: field("touchControls").value };
	for (const name of NUMBER_FIELDS) {
		// A half-typed number shouldn't wipe the saved value.
		raw[name] = field(name).value === "" ? settings[name] : field(name).value;
	}
	return sanitizeSettings(raw);
}

function applySettings(next: IAsteroidSettings): void {
	// The demos restart so they show the new speed and numbers straight away.
	if (NUMBER_FIELDS.some((name) => next[name] !== settings[name])) {
		previewGame = null;
		calibrationGame = null;
	}
	settings = next;
	saveSettings(settings);
	colorPanel.show(settings);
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

// ---------- Game loop ----------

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
	step: { dt: number; now: number }, pickColor?: () => AsteroidColor): IGame | null {
	if (width <= 0 || height <= 0) {
		return demo;
	}
	const running = demo ?? createGame(width, height, gameOptions(true, pickColor));
	resizeGame(running, width, height);
	stepGame(running, step.dt, demoControls(step.now));
	drawGame(fitCanvas(target, width, height), running, settings);
	return running;
}

function playerControls(): IControls {
	return {
		brake: input.isHeld("brake"),
		fire: input.isHeld("fire"),
		left: input.isHeld("left"),
		right: input.isHeld("right"),
		thrust: input.isHeld("thrust"),
	};
}

function showHud(current: IGame): void {
	const lives = current.lives === Infinity ? "∞" : String(current.lives);
	const time = formatDuration(current.playedMs);
	const text = `${current.score}|${lives}|${time}|${current.state}`;
	if (text === hudText) {
		return;
	}
	hudText = text;
	el("as-score").textContent = String(current.score);
	el("as-lives").textContent = lives;
	el("as-time").textContent = time;

	statusBox.hidden = current.state === "playing";
	statusText.textContent = current.state === "over" ? "Game over" : "Paused";
	statusDetail.hidden = current.state !== "over";
	statusDetail.textContent = `Score ${current.score} in ${time}`;
	statusButton.textContent = current.state === "over" ? "Play again" : "Resume";
	pauseButton.textContent = current.state === "paused" ? "Resume" : "Pause";
	pauseButton.disabled = current.state === "over";
}

function frame(now: number): void {
	const step = { dt: Math.min(MAX_STEP_SECONDS, (now - lastFrame) / 1000), now };
	lastFrame = now;
	gamepads.poll();

	if (game && !playScreen.hidden) {
		resizeGame(game, stage.clientWidth, stage.clientHeight);
		stepGame(game, step.dt, playerControls());
		if (game.state === "over") {
			history.end();
		}
		drawGame(fitCanvas(canvas, game.width, game.height), game, settings);
		showHud(game);
	} else if (!calibrationOverlay.hidden) {
		const area = calibrationCanvas.parentElement;
		calibrationGame = runDemo(calibrationGame, calibrationCanvas, area?.clientWidth ?? 0, area?.clientHeight ?? 0, step,
			() => calibrationTarget);
	} else {
		const styles = getComputedStyle(previewWrap);
		const width = previewWrap.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
		previewGame = runDemo(previewGame, previewCanvas, width, Math.round(width * PREVIEW_ASPECT), step);
	}
	requestAnimationFrame(frame);
}

// ---------- Playing ----------

function wantsTouchControls(): boolean {
	if (settings.touchControls !== "auto") {
		return settings.touchControls === "on";
	}
	return window.matchMedia("(pointer: coarse)").matches;
}

function restart(): void {
	const current = createGame(stage.clientWidth, stage.clientHeight, gameOptions(false));
	game = current;
	history.begin(() => ({ durationMs: current.playedMs, stats: { score: current.score } }));
	hudText = "";
	playScreen.focus();
}

function start(): void {
	applySettings(readForm());
	writeForm(settings);
	playScreen.hidden = false;
	touchPad.hidden = !wantsTouchControls();
	document.documentElement.classList.add("vb-playing");
	restart();
}

function exit(): void {
	history.end();
	playScreen.hidden = true;
	document.documentElement.classList.remove("vb-playing");
	game = null;
	input.releaseAll();
}

function togglePause(): void {
	if (!game) {
		return;
	}
	if (game.state === "over") {
		restart();
	} else {
		game.state = game.state === "paused" ? "playing" : "paused";
		playScreen.focus();
	}
}

function pauseIfPlaying(): void {
	input.releaseAll();
	if (game?.state === "playing") {
		game.state = "paused";
	}
}

function handleAction(action: Action): void {
	if (playScreen.hidden) {
		return;
	}
	if (action === "pause") {
		togglePause();
	} else if (action === "quit") {
		exit();
	}
}

// ---------- Wiring ----------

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

	window.addEventListener("keydown", (event) => {
		const action = KEY_BINDINGS[event.code];
		if (playScreen.hidden || !action || event.metaKey || event.ctrlKey || event.altKey) {
			return;
		}
		event.preventDefault();
		input.press(action, event.code);
	});
	window.addEventListener("keyup", (event) => {
		const action = KEY_BINDINGS[event.code];
		if (action) {
			input.release(action, event.code);
		}
	});
	window.addEventListener("blur", pauseIfPlaying);
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) {
			pauseIfPlaying();
		}
	});

	pauseButton.addEventListener("click", togglePause);
	statusButton.addEventListener("click", togglePause);
	el("as-btn-restart").addEventListener("click", restart);
	el("as-btn-menu").addEventListener("click", exit);
	wireTouchButtons(touchPad, input);
}

writeForm(settings);
applySettings(settings);
wire();
requestAnimationFrame(frame);
