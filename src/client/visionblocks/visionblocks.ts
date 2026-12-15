import { createCalibration } from "./calibration";
import { nativePrimariesAvailable, paintColor } from "./color";
import { Game } from "./game";
import { Action, GamepadPoller, InputHub, KEY_BINDINGS } from "./input";
import { pieceCells } from "./pieces";
import { BoardCanvas, boardPixelSize, fitCellSize, IBoardContents, IPalette } from "./renderer";
import { DEFAULT_SETTINGS, IVisionSettings, loadSettings, parseColorText, saveSettings, sanitizeSettings } from "./settings";

// Held left/right waits this long before auto-repeating, then repeats at the second rate.
const SHIFT_DELAY_MS = 170;
const SHIFT_REPEAT_MS = 50;
const SOFT_DROP_REPEAT_MS = 40;
const MAX_FRAME_MS = 100;

type Mode = "config" | "play" | "calibrate";
type RepeatAction = "left" | "right" | "softDrop";

function el<T extends HTMLElement>(id: string): T {
	const found = document.getElementById(id);
	if (!found) {
		throw new Error(`visionblocks: missing #${id}`);
	}
	return found as T;
}

const root = el<HTMLElement>("vb-root");
const form = el<HTMLFormElement>("vb-config-form");
const previewWrap = el<HTMLElement>("vb-preview");
const previewNote = el<HTMLElement>("vb-preview-note");
const preview = new BoardCanvas(el<HTMLCanvasElement>("vb-preview-canvas"));

const playScreen = el<HTMLElement>("vb-play");
const boardWrap = el<HTMLElement>("vb-board-wrap");
const board = new BoardCanvas(el<HTMLCanvasElement>("vb-board"));
const nextPiece = new BoardCanvas(el<HTMLCanvasElement>("vb-next"));
const scoreOut = el<HTMLElement>("vb-score");
const linesOut = el<HTMLElement>("vb-lines");
const levelOut = el<HTMLElement>("vb-level");
const statusBox = el<HTMLElement>("vb-status");
const statusText = el<HTMLElement>("vb-status-text");
const statusDetail = el<HTMLElement>("vb-status-detail");
const timeOut = el<HTMLElement>("vb-time");
const statusButton = el<HTMLButtonElement>("vb-status-btn");
const pauseButton = el<HTMLButtonElement>("vb-btn-pause");
const touchPad = el<HTMLElement>("vb-touch");

const COLOR_FIELDS = ["colorA", "colorB", "colorC", "colorD"] as const;
const NUMBER_FIELDS = ["cellSize", "columns", "rows", "gridWidth"] as const;

let settings: IVisionSettings = loadSettings();
// The colours actually painted: the stored hex values, possibly as Display P3 (see color.ts).
let paint: IPalette = settings;
let mode: Mode = "config";
let game: Game | null = null;
let lastFrame = performance.now();
let lastHorizontal: "left" | "right" = "left";
let hudKey = "";
const repeatAt: Record<RepeatAction, number> = { left: 0, right: 0, softDrop: 0 };

const input = new InputHub(handleAction);
const gamepads = new GamepadPoller(input);

function field(name: string): HTMLInputElement | HTMLSelectElement {
	return form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
}

// ---------- Configure screen ----------

function hexField(name: string): HTMLInputElement {
	return form.querySelector(`[data-hex-for="${name}"]`) as HTMLInputElement;
}

function writeForm(values: IVisionSettings): void {
	for (const name of COLOR_FIELDS) {
		field(name).value = values[name];
	}
	for (const name of NUMBER_FIELDS) {
		field(name).value = String(values[name]);
	}
	field("touchControls").value = values.touchControls;
	(field("nativePrimaries") as HTMLInputElement).checked = values.nativePrimaries;
}

function readForm(): IVisionSettings {
	const raw: Record<string, unknown> = {};
	for (const name of [...COLOR_FIELDS, ...NUMBER_FIELDS, "touchControls"]) {
		raw[name] = field(name).value;
	}
	raw.nativePrimaries = (field("nativePrimaries") as HTMLInputElement).checked;
	// A half-typed number shouldn't wipe the saved value, so blanks fall back to the current setting.
	for (const name of NUMBER_FIELDS) {
		if (raw[name] === "") {
			raw[name] = settings[name];
		}
	}
	return sanitizeSettings(raw);
}

function applySettings(next: IVisionSettings): void {
	settings = next;
	saveSettings(settings);
	paint = {
		colorA: paintColor(settings.colorA, settings.nativePrimaries),
		colorB: paintColor(settings.colorB, settings.nativePrimaries),
		colorC: paintColor(settings.colorC, settings.nativePrimaries),
		colorD: paintColor(settings.colorD, settings.nativePrimaries),
	};
	root.style.setProperty("--vb-a", paint.colorA);
	root.style.setProperty("--vb-b", paint.colorB);
	root.style.setProperty("--vb-c", paint.colorC);
	root.style.setProperty("--vb-d", paint.colorD);
	for (const name of COLOR_FIELDS) {
		const text = hexField(name);
		// Leave the box alone while someone is typing in it.
		if (document.activeElement !== text) {
			text.value = settings[name];
			text.classList.remove("vb-hex-invalid");
		}
	}
	renderPreview();
}

// A made-up board so colour choices can be judged before playing.
function sampleBoard(columns: number, rows: number): IBoardContents {
	const locked = new Set<number>();
	const depth = Math.max(1, Math.min(4, Math.floor(rows / 4)));
	for (let k = 0; k < depth; k++) {
		const y = rows - 1 - k;
		const hole = (k * 3 + 2) % columns;
		for (let x = 0; x < columns; x++) {
			const ragged = k === depth - 1 && x % 3 === 0;
			if (x !== hole && !ragged) {
				locked.add(y * columns + x);
			}
		}
	}

	const originX = Math.floor((columns - 3) / 2);
	const originY = Math.floor(rows / 3);
	return {
		active: pieceCells("T", 0).map(([x, y]) => [x + originX, y + originY] as const),
		isLocked: (x, y) => locked.has(y * columns + x),
	};
}

function renderPreview(): void {
	if (mode !== "config") {
		return;
	}

	const styles = getComputedStyle(previewWrap);
	const availableWidth = previewWrap.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
	const availableHeight = Math.max(240, window.innerHeight * 0.75);
	const size = fitCellSize(settings.cellSize, settings.columns, settings.rows, settings.gridWidth, availableWidth, availableHeight);

	preview.setLayout(settings.columns, settings.rows, size, settings.gridWidth);
	preview.draw(paint, sampleBoard(settings.columns, settings.rows));

	const actual = boardPixelSize(settings.columns, settings.rows, settings.cellSize, settings.gridWidth);
	previewNote.textContent = size < settings.cellSize
		? `Full size is ${actual.width}×${actual.height}px; shrunk here to ${size}px squares to fit.`
		: `${actual.width}×${actual.height}px board.`;
}

// ---------- Play screen ----------

function wantsTouchControls(): boolean {
	if (settings.touchControls !== "auto") {
		return settings.touchControls === "on";
	}
	return window.matchMedia("(pointer: coarse)").matches;
}

function layoutBoard(): void {
	if (!game) {
		return;
	}

	const size = fitCellSize(settings.cellSize, game.columns, game.rows, settings.gridWidth, boardWrap.clientWidth, boardWrap.clientHeight);
	board.setLayout(game.columns, game.rows, size, settings.gridWidth);
	nextPiece.setLayout(4, 2, Math.max(6, Math.min(size, 18)), settings.gridWidth);
	// Resizing a canvas clears it, so repaint now rather than leaving a blank frame.
	hudKey = "";
	render(game);
}

function startGame(): void {
	applySettings(readForm());
	writeForm(settings);

	game = new Game(settings.columns, settings.rows);
	mode = "play";
	input.releaseAll();
	touchPad.hidden = !wantsTouchControls();
	playScreen.classList.toggle("vb-has-touch", !touchPad.hidden);
	playScreen.hidden = false;
	document.documentElement.classList.add("vb-playing");
	layoutBoard();
	playScreen.focus();
}

function exitToConfig(): void {
	mode = "config";
	game = null;
	input.releaseAll();
	playScreen.hidden = true;
	document.documentElement.classList.remove("vb-playing");
	renderPreview();
}

function togglePause(): void {
	if (!game) {
		return;
	}

	if (game.state === "over") {
		startGame();
		return;
	}

	game.togglePause();
	input.releaseAll();
}

function handleAction(action: Action): void {
	const now = performance.now();

	if (mode === "calibrate") {
		return;
	}

	if (mode === "config") {
		// Lets a controller start the game without touching the mouse.
		if (action === "pause" || action === "rotateCw") {
			startGame();
		}
		return;
	}

	if (!game) {
		return;
	}

	if (action === "pause") {
		togglePause();
		return;
	}
	if (action === "quit") {
		exitToConfig();
		return;
	}
	if (game.state !== "playing") {
		return;
	}

	switch (action) {
		case "left":
		case "right":
			lastHorizontal = action;
			game.move(action === "left" ? -1 : 1);
			repeatAt[action] = now + SHIFT_DELAY_MS;
			break;
		case "softDrop":
			game.softDrop();
			repeatAt.softDrop = now + SOFT_DROP_REPEAT_MS;
			break;
		case "hardDrop":
			game.hardDrop();
			break;
		case "rotateCw":
			game.rotate(1);
			break;
		case "rotateCcw":
			game.rotate(-1);
			break;
	}
}

function processHeldInputs(active: Game, now: number): void {
	const leftHeld = input.isHeld("left");
	const rightHeld = input.isHeld("right");
	const direction: RepeatAction | null = leftHeld && rightHeld ? lastHorizontal : leftHeld ? "left" : rightHeld ? "right" : null;

	if (direction) {
		for (let steps = 0; now >= repeatAt[direction] && steps < active.columns; steps++) {
			active.move(direction === "left" ? -1 : 1);
			repeatAt[direction] += SHIFT_REPEAT_MS;
		}
	}

	if (input.isHeld("softDrop")) {
		for (let steps = 0; now >= repeatAt.softDrop && steps < active.rows; steps++) {
			active.softDrop();
			repeatAt.softDrop += SOFT_DROP_REPEAT_MS;
		}
	}
}

function drawNextPiece(active: Game): void {
	const kind = active.queue[0];
	const cells = pieceCells(kind, 0);
	const minX = Math.min(...cells.map(([x]) => x));
	const maxX = Math.max(...cells.map(([x]) => x));
	const minY = Math.min(...cells.map(([, y]) => y));
	const offsetX = Math.floor((4 - (maxX - minX + 1)) / 2) - minX;
	nextPiece.draw(paint, {
		active: cells.map(([x, y]) => [x + offsetX, y - minY] as const),
		isLocked: () => false,
	});
}

// 0:07, 12:34, or 1:02:03 once past an hour.
function formatDuration(ms: number): string {
	const total = Math.floor(ms / 1000);
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = String(total % 60).padStart(2, "0");
	return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

function updateHud(active: Game): void {
	const played = formatDuration(active.playedMs);
	const key = `${played}|${active.score}|${active.lines}|${active.level}|${active.queue[0]}|${active.state}`;
	if (key === hudKey) {
		return;
	}
	hudKey = key;

	timeOut.textContent = played;
	scoreOut.textContent = String(active.score);
	linesOut.textContent = String(active.lines);
	levelOut.textContent = String(active.level);
	drawNextPiece(active);

	pauseButton.textContent = active.state === "paused" ? "Resume" : "Pause";
	pauseButton.disabled = active.state === "over";
	statusBox.hidden = active.state === "playing";
	statusText.textContent = active.state === "over" ? "Game over" : "Paused";
	statusDetail.hidden = active.state !== "over";
	statusDetail.textContent = `You played for ${played}`;
	statusButton.textContent = active.state === "over" ? "Play again" : "Resume";
}

function render(active: Game): void {
	board.draw(paint, { active: active.activeCells(), isLocked: (x, y) => active.isLocked(x, y) });
	updateHud(active);
}

function frame(now: number): void {
	const delta = Math.min(now - lastFrame, MAX_FRAME_MS);
	lastFrame = now;

	gamepads.poll();

	if (mode === "play" && game) {
		if (game.state === "playing") {
			processHeldInputs(game, now);
			game.tick(delta);
		}
		render(game);
	}

	window.requestAnimationFrame(frame);
}

function pauseIfPlaying(): void {
	input.releaseAll();
	if (mode === "play" && game?.state === "playing") {
		game.togglePause();
	}
}

// ---------- Wiring ----------

function wireConfigScreen(): void {
	form.addEventListener("input", () => applySettings(readForm()));
	form.addEventListener("change", () => writeForm(settings));
	form.addEventListener("submit", (event) => {
		event.preventDefault();
		startGame();
	});

	for (const name of COLOR_FIELDS) {
		const text = hexField(name);
		const commit = () => {
			text.value = settings[name];
			text.classList.remove("vb-hex-invalid");
		};

		// Runs before the form-level input listener, which then saves and redraws the preview.
		text.addEventListener("input", () => {
			const parsed = parseColorText(text.value);
			text.classList.toggle("vb-hex-invalid", parsed === null && text.value.trim() !== "");
			if (parsed) {
				field(name).value = parsed;
			}
		});
		text.addEventListener("focus", () => text.select());
		text.addEventListener("blur", commit);
		text.addEventListener("keydown", (event) => {
			// Enter confirms the colour instead of submitting the form and starting the game.
			if (event.key === "Enter") {
				event.preventDefault();
				text.blur();
			} else if (event.key === "Escape") {
				commit();
				text.blur();
			}
		});
	}

	const calibration = createCalibration({
		apply: applySettings,
		close: () => {
			mode = "config";
			document.documentElement.classList.remove("vb-playing");
			writeForm(settings);
			applySettings(settings);
		},
		paint: () => paint,
		settings: () => settings,
	});
	el<HTMLButtonElement>("vb-calibrate").addEventListener("click", () => {
		mode = "calibrate";
		input.releaseAll();
		document.documentElement.classList.add("vb-playing");
		calibration.open();
	});

	el<HTMLButtonElement>("vb-reset").addEventListener("click", () => {
		writeForm(DEFAULT_SETTINGS);
		applySettings({ ...DEFAULT_SETTINGS });
	});

	el<HTMLButtonElement>("vb-swap").addEventListener("click", () => {
		writeForm({ ...settings, colorA: settings.colorB, colorB: settings.colorA });
		applySettings(readForm());
	});
}

function wirePlayScreen(): void {
	window.addEventListener("keydown", (event) => {
		const action = KEY_BINDINGS[event.code];
		if (mode !== "play" || !action) {
			return;
		}
		event.preventDefault();
		if (!event.repeat) {
			input.press(action, `key:${event.code}`);
		}
	});

	window.addEventListener("keyup", (event) => {
		const action = KEY_BINDINGS[event.code];
		if (mode !== "play" || !action) {
			return;
		}
		event.preventDefault();
		input.release(action, `key:${event.code}`);
	});

	pauseButton.addEventListener("click", () => togglePause());
	statusButton.addEventListener("click", () => togglePause());
	el<HTMLButtonElement>("vb-btn-restart").addEventListener("click", () => startGame());
	el<HTMLButtonElement>("vb-btn-menu").addEventListener("click", () => exitToConfig());

	// Clicked buttons keep focus, and Space/Enter would then "click" them too.
	playScreen.addEventListener("click", (event) => {
		if (event.target instanceof HTMLButtonElement) {
			event.target.blur();
		}
	});

	for (const button of touchPad.querySelectorAll<HTMLButtonElement>("[data-action]")) {
		const action = button.dataset.action as Action;
		const release = (event: PointerEvent) => {
			button.classList.remove("vb-down");
			input.release(action, `touch:${event.pointerId}`);
		};

		button.addEventListener("pointerdown", (event) => {
			event.preventDefault();
			button.setPointerCapture(event.pointerId);
			button.classList.add("vb-down");
			input.press(action, `touch:${event.pointerId}`);
		});
		button.addEventListener("pointerup", release);
		button.addEventListener("pointercancel", release);
		button.addEventListener("lostpointercapture", release);
		button.addEventListener("contextmenu", (event) => event.preventDefault());
	}

	window.addEventListener("blur", pauseIfPlaying);
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) {
			pauseIfPlaying();
		}
	});

	new ResizeObserver(() => layoutBoard()).observe(boardWrap);
}

function init(): void {
	el<HTMLElement>("vb-native-note").textContent = nativePrimariesAvailable()
		? "Your screen is wide-colour, so this keeps red from lighting green subpixels and green from lighting red ones."
		: "Not available on this screen or browser, so colours are drawn normally.";
	writeForm(settings);
	applySettings(settings);
	wireConfigScreen();
	wirePlayScreen();
	new ResizeObserver(() => renderPreview()).observe(previewWrap);
	window.requestAnimationFrame(frame);
}

init();
