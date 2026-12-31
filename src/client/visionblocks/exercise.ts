// The Vision Blocks game itself, using the settings saved on the settings page.

import { applyColorVariables, IPalette } from "../vision-common/color";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { leaveFor, onShownAgain } from "../vision-common/navigation";
import { GamepadPoller, InputHub, wireTouchButtons } from "../vision-common/input";
import { formatDuration } from "../vision-common/timer";
import { Game } from "./game";
import { Action, KEY_BINDINGS, readPad } from "./input";
import { pieceCells } from "./pieces";
import { BoardCanvas, fitCellSize } from "./renderer";
import { HISTORY_ACTIVITY, HISTORY_COLUMNS, IVisionSettings, loadSettings, SETTINGS_URL } from "./settings";
import { SwapSchedule } from "./swap";

// Held left/right waits this long before auto-repeating, then repeats at the second rate.
const SHIFT_DELAY_MS = 170;
const SHIFT_REPEAT_MS = 50;
const SOFT_DROP_REPEAT_MS = 40;
const MAX_FRAME_MS = 100;

type RepeatAction = "left" | "right" | "softDrop";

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

const settings: IVisionSettings = loadSettings();
// The colours actually painted: the stored hex values, possibly as Display P3 (see color.ts).
const paint: IPalette = applyColorVariables(el("vb-root"), settings);
let game: Game | null = null;
let lastFrame = performance.now();
let lastHorizontal: "left" | "right" = "left";
let hudKey = "";
// Present only while playing with colour swapping on.
let swaps: SwapSchedule | null = null;
const repeatAt: Record<RepeatAction, number> = { left: 0, right: 0, softDrop: 0 };

const input = new InputHub<Action>(handleAction);
const gamepads = new GamepadPoller(input, readPad);
const history = new SessionHistory(HISTORY_ACTIVITY, HISTORY_COLUMNS);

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

	const size = fitCellSize(settings.cellSize, game.columns, game.rows, settings.gridWidth, boardWrap.clientWidth, boardWrap.clientHeight, settings.guides);
	board.setLayout(game.columns, game.rows, size, settings.gridWidth, settings.guides);
	nextPiece.setLayout(4, 2, Math.max(6, Math.min(size, 18)), settings.gridWidth, false, settings.guides);
	// Resizing a canvas clears it, so repaint now rather than leaving a blank frame.
	hudKey = "";
	render(game);
}

function startGame(): void {
	const current = new Game(settings.columns, settings.rows, settings.rememberColors);
	game = current;
	history.begin(() => ({ durationMs: current.playedMs, stats: { score: current.score } }));
	swaps = settings.swapColors ? new SwapSchedule(settings.swapMinSeconds, settings.swapMaxSeconds) : null;
	input.releaseAll();
	layoutBoard();
	playScreen.focus();
}

function exit(): void {
	history.end();
	leaveFor(SETTINGS_URL);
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
	if (!game) {
		return;
	}

	if (action === "pause") {
		togglePause();
		return;
	}
	if (action === "quit") {
		exit();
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

	if (game) {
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
	if (game?.state === "playing") {
		game.togglePause();
	}
}

function wire(): void {
	window.addEventListener("keydown", (event) => {
		const action = KEY_BINDINGS[event.code];
		if (!action) {
			return;
		}
		event.preventDefault();
		if (!event.repeat) {
			input.press(action, `key:${event.code}`);
		}
	});

	window.addEventListener("keyup", (event) => {
		const action = KEY_BINDINGS[event.code];
		if (!action) {
			return;
		}
		event.preventDefault();
		input.release(action, `key:${event.code}`);
	});

	pauseButton.addEventListener("click", () => togglePause());
	statusButton.addEventListener("click", () => togglePause());
	el<HTMLButtonElement>("vb-btn-restart").addEventListener("click", () => startGame());
	el<HTMLButtonElement>("vb-btn-menu").addEventListener("click", () => exit());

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
	document.documentElement.classList.add("vb-playing");
	touchPad.hidden = !wantsTouchControls();
	playScreen.classList.toggle("vb-has-touch", !touchPad.hidden);
	wire();
	// Shown again from Back or Forward: start fresh, with any settings changed since.
	onShownAgain(() => window.location.reload());
	startGame();
	window.requestAnimationFrame(frame);
}

init();
