// The Vision Asteroids game itself, using the settings saved on the settings page.

import { applyColorVariables } from "../vision-common/color";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { leaveFor, onShownAgain } from "../vision-common/navigation";
import { GamepadPoller, InputHub, wireTouchButtons } from "../vision-common/input";
import { formatDuration } from "../vision-common/timer";
import { drawGame, fitCanvas } from "./draw";
import { createGame, IControls, IGame, resizeGame, stepGame } from "./game";
import { Action, KEY_BINDINGS, readPad } from "./input";
import { depthSeparation, gameOptions, HISTORY_ACTIVITY, HISTORY_COLUMNS, IAsteroidSettings, loadSettings, SETTINGS_URL } from "./settings";

// Longest step the game takes at once, so a slow frame can't move things through each other.
const MAX_STEP_SECONDS = 0.05;

const playScreen = el("as-play");
const stage = el("as-stage");
const canvas = el<HTMLCanvasElement>("as-canvas");
const statusBox = el("as-status");
const statusText = el("as-status-text");
const statusDetail = el("as-status-detail");
const statusButton = el<HTMLButtonElement>("as-status-btn");
const pauseButton = el<HTMLButtonElement>("as-btn-pause");
const touchPad = el("as-touch");

const settings: IAsteroidSettings = loadSettings();
let game: IGame | null = null;
let hudText = "";
let lastFrame = performance.now();

const input = new InputHub<Action>(handleAction);
const gamepads = new GamepadPoller(input, readPad);
const history = new SessionHistory(HISTORY_ACTIVITY, HISTORY_COLUMNS);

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
	const dt = Math.min(MAX_STEP_SECONDS, (now - lastFrame) / 1000);
	lastFrame = now;
	gamepads.poll();

	if (game) {
		resizeGame(game, stage.clientWidth, stage.clientHeight);
		stepGame(game, dt, playerControls());
		if (game.state === "over") {
			history.end();
		}
		drawGame(fitCanvas(canvas, game.width, game.height), game, settings, depthSeparation(settings));
		showHud(game);
	}
	requestAnimationFrame(frame);
}

function wantsTouchControls(): boolean {
	if (settings.touchControls !== "auto") {
		return settings.touchControls === "on";
	}
	return window.matchMedia("(pointer: coarse)").matches;
}

function restart(): void {
	const current = createGame(stage.clientWidth, stage.clientHeight, gameOptions(settings, false));
	game = current;
	history.begin(() => ({ durationMs: current.playedMs, stats: { score: current.score } }));
	hudText = "";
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
	if (action === "pause") {
		togglePause();
	} else if (action === "quit") {
		exit();
	}
}

function wire(): void {
	window.addEventListener("keydown", (event) => {
		const action = KEY_BINDINGS[event.code];
		if (!action || event.metaKey || event.ctrlKey || event.altKey) {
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

function init(): void {
	applyColorVariables(el("vb-root"), settings);
	document.documentElement.classList.add("vb-playing");
	touchPad.hidden = !wantsTouchControls();
	wire();
	// Shown again from Back or Forward: start fresh, with any settings changed since.
	onShownAgain(() => window.location.reload());
	restart();
	requestAnimationFrame(frame);
}

init();
