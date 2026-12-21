import { CalibrationTarget } from "../vision-common/calibration";
import { IPalette } from "../vision-common/color";
import { createColorPanel } from "../vision-common/colorPanel";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { formatDuration } from "../vision-common/timer";
import { Game } from "./game";
import { GamepadPoller, InputHub, wireTouchButtons } from "../vision-common/input";
import { Action, KEY_BINDINGS, readPad } from "./input";
import { pieceCells } from "./pieces";
import { BlockColor, BoardCanvas, boardPixelSize, fitCellSize, IBoardContents } from "./renderer";
import { DEFAULT_SETTINGS, IVisionSettings, loadSettings, saveSettings, sanitizeSettings } from "./settings";
import { SwapSchedule } from "./swap";

// Held left/right waits this long before auto-repeating, then repeats at the second rate.
const SHIFT_DELAY_MS = 170;
const SHIFT_REPEAT_MS = 50;
const SOFT_DROP_REPEAT_MS = 40;
const MAX_FRAME_MS = 100;

type Mode = "config" | "play" | "calibrate";
type RepeatAction = "left" | "right" | "softDrop";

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

const NUMBER_FIELDS = ["cellSize", "columns", "rows", "gridWidth", "swapMinSeconds", "swapMaxSeconds"] as const;

let settings: IVisionSettings = loadSettings();
// The colours actually painted: the stored hex values, possibly as Display P3 (see color.ts).
let paint: IPalette = settings;
let mode: Mode = "config";
let game: Game | null = null;
let lastFrame = performance.now();
let lastHorizontal: "left" | "right" = "left";
let hudKey = "";
// Present only while playing with colour swapping on.
let swaps: SwapSchedule | null = null;
const repeatAt: Record<RepeatAction, number> = { left: 0, right: 0, softDrop: 0 };

const input = new InputHub<Action>(handleAction);
const gamepads = new GamepadPoller(input, readPad);
const history = new SessionHistory("visionblocks", [{ key: "score", label: "Score" }]);

const calibrationCanvas = document.createElement("canvas");
const calibrationBoard = new BoardCanvas(calibrationCanvas);
const colorPanel = createColorPanel({
	apply: (colors) => applySettings({ ...settings, ...colors }),
	colors: () => settings,
	defaults: DEFAULT_SETTINGS,
	drawPattern: drawCalibrationPattern,
	form,
	names: {
		colorA: { full: "the first eye's blocks", short: "Color A blocks" },
		colorB: { full: "the other eye's blocks", short: "Color B blocks" },
	},
	onCalibrateClose: () => {
		mode = "config";
		renderPreview();
	},
	onCalibrateOpen: () => {
		mode = "calibrate";
		input.releaseAll();
	},
	patternNoun: "squares",
	root,
});

function field(name: string): HTMLInputElement | HTMLSelectElement {
	return form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
}

// ---------- Configure screen ----------

function writeForm(values: IVisionSettings): void {
	for (const name of NUMBER_FIELDS) {
		field(name).value = String(values[name]);
	}
	field("touchControls").value = values.touchControls;
	(field("swapColors") as HTMLInputElement).checked = values.swapColors;
	(field("rememberColors") as HTMLInputElement).checked = values.rememberColors;
}

function readForm(): IVisionSettings {
	const raw: Record<string, unknown> = {
		...colorPanel.read(),
		rememberColors: (field("rememberColors") as HTMLInputElement).checked,
		swapColors: (field("swapColors") as HTMLInputElement).checked,
	};
	for (const name of [...NUMBER_FIELDS, "touchControls"]) {
		raw[name] = field(name).value;
	}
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
	paint = colorPanel.show(settings);
	field("swapMinSeconds").disabled = !settings.swapColors;
	field("swapMaxSeconds").disabled = !settings.swapColors;
	renderPreview();
}

// A checkerboard of the colour being hidden: big, high-contrast edges are the hardest test.
function drawCalibrationPattern(stage: HTMLElement, target: CalibrationTarget): void {
	if (!calibrationCanvas.isConnected) {
		stage.append(calibrationCanvas);
	}

	const count = 6;
	const size = fitCellSize(120, count, count, settings.gridWidth, stage.clientWidth, stage.clientHeight);
	calibrationBoard.setLayout(count, count, size, settings.gridWidth);

	const isChecked = (x: number, y: number) => (x + y) % 2 === 0;
	calibrationBoard.draw(paint, { active: [], activeColor: target, colorAt: (x, y) => isChecked(x, y) ? target : null });
}

// A made-up board so colour choices can be judged before playing.
function sampleBoard(columns: number, rows: number, rememberColors: boolean): IBoardContents {
	const locked = new Map<number, BlockColor>();
	const depth = Math.max(1, Math.min(4, Math.floor(rows / 4)));
	for (let k = 0; k < depth; k++) {
		const y = rows - 1 - k;
		const hole = (k * 3 + 2) % columns;
		for (let x = 0; x < columns; x++) {
			const ragged = k === depth - 1 && x % 3 === 0;
			if (x !== hole && !ragged) {
				// Remembered colours change every couple of squares, like pieces of both colours landing side by side.
				locked.set(y * columns + x, rememberColors && Math.floor((x + k) / 2) % 2 === 0 ? "colorA" : "colorB");
			}
		}
	}

	const originX = Math.floor((columns - 3) / 2);
	const originY = Math.floor(rows / 3);
	return {
		active: pieceCells("T", 0).map(([x, y]) => [x + originX, y + originY] as const),
		activeColor: "colorA",
		colorAt: (x, y) => locked.get(y * columns + x) ?? null,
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
	preview.draw(paint, sampleBoard(settings.columns, settings.rows, settings.rememberColors));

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

	const current = new Game(settings.columns, settings.rows, settings.rememberColors);
	game = current;
	history.begin(() => ({ durationMs: current.playedMs, stats: { score: current.score } }));
	swaps = settings.swapColors ? new SwapSchedule(settings.swapMinSeconds, settings.swapMaxSeconds) : null;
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
	history.end();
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

function playPaint(): IPalette {
	return swaps?.isSwapped ? { ...paint, colorA: paint.colorB, colorB: paint.colorA } : paint;
}

function drawNextPiece(active: Game): void {
	const { color, kind } = active.queue[0];
	const cells = pieceCells(kind, 0);
	const minX = Math.min(...cells.map(([x]) => x));
	const maxX = Math.max(...cells.map(([x]) => x));
	const minY = Math.min(...cells.map(([, y]) => y));
	const offsetX = Math.floor((4 - (maxX - minX + 1)) / 2) - minX;
	nextPiece.draw(playPaint(), {
		active: cells.map(([x, y]) => [x + offsetX, y - minY] as const),
		activeColor: color,
		colorAt: () => null,
	});
}

function updateHud(active: Game): void {
	const played = formatDuration(active.playedMs);
	const key = `${played}|${active.score}|${active.lines}|${active.level}|${active.queue[0].kind}${active.queue[0].color}|${active.state}|${swaps?.isSwapped}`;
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
	board.draw(playPaint(), {
		active: active.activeCells(),
		activeColor: active.active?.color ?? "colorA",
		colorAt: (x, y) => active.colorAt(x, y),
	});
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
			swaps?.update(game.playedMs);
		}
		if (game.state === "over") {
			history.end();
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

	el<HTMLButtonElement>("vb-reset").addEventListener("click", () => {
		writeForm(DEFAULT_SETTINGS);
		applySettings({ ...DEFAULT_SETTINGS });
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

	wireTouchButtons(touchPad, input);

	window.addEventListener("blur", pauseIfPlaying);
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) {
			pauseIfPlaying();
		}
	});

	new ResizeObserver(() => layoutBoard()).observe(boardWrap);
}

function init(): void {
	writeForm(settings);
	applySettings(settings);
	wireConfigScreen();
	wirePlayScreen();
	new ResizeObserver(() => renderPreview()).observe(previewWrap);
	window.requestAnimationFrame(frame);
}

init();
