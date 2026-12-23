// The random dot stereogram exercise itself, using the settings saved on the settings page.
//
// Left and right arrows (or A and D) make the circle smaller and bigger; up and down (or W and S) shift the two eyes'
// copies of it apart, one way or the other, which moves it nearer or further in depth. Q and E make the dots smaller
// and bigger, and R draws new random dots.

import { applyColorVariables } from "../vision-common/color";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { leaveFor, onShownAgain } from "../vision-common/navigation";
import { DOT_SIZE_LIMITS, HISTORY_ACTIVITY, HISTORY_COLUMNS, IStereogramSettings, loadSettings, SETTINGS_URL } from "./settings";
import { ICircle, Stereogram } from "./stereogram";

// Held touch buttons wait, then repeat, like a held key.
const REPEAT_DELAY_MS = 350;
const REPEAT_MS = 50;
// The smallest circle, in dots across its radius.
const MIN_RADIUS_DOTS = 2;

const stage = el("sg-stage");
const canvas = el<HTMLCanvasElement>("sg-canvas");

const settings: IStereogramSettings = loadSettings();
const stereogram = new Stereogram();
const circle: ICircle = { radius: settings.radius, shift: 0 };
// Starts at the saved size; Q and E change it for this session only.
let dotSize = settings.dotSize;
// The furthest colour A's copy went each way this session, in dots.
let furthestLeft = 0;
let furthestRight = 0;

const history = new SessionHistory(HISTORY_ACTIVITY, HISTORY_COLUMNS);

function signed(value: number): string {
	return value === 0 ? "0" : value > 0 ? `+${value}` : `−${-value}`;
}

// Keeps both copies of the circle wholly on screen, shrinking it first if it can't fit.
function fit(radius: number, shift: number): ICircle {
	const dot = dotSize;
	const halfWidth = stage.clientWidth / 2;
	const halfHeight = stage.clientHeight / 2;
	const fitted = Math.max(MIN_RADIUS_DOTS * dot, Math.min(radius, halfWidth, halfHeight));
	const maxShift = Math.max(0, Math.floor((halfWidth - fitted) / dot));
	return { radius: fitted, shift: Math.min(maxShift, Math.max(-maxShift, shift)) };
}

function update(radius: number, shift: number): void {
	Object.assign(circle, fit(radius, shift));
	furthestLeft = Math.min(furthestLeft, circle.shift);
	furthestRight = Math.max(furthestRight, circle.shift);
	stereogram.draw(canvas, stage.clientWidth, stage.clientHeight, dotSize, circle, settings);
	el("sg-radius").textContent = `${Math.round(circle.radius)}`;
	el("sg-shift").textContent = signed(circle.shift);
	el("sg-dot-size").textContent = `${dotSize}`;
}

// One press: a dot's worth of size or shift.
function resize(direction: 1 | -1): void {
	update(circle.radius + direction * dotSize, circle.shift);
}

function shift(direction: 1 | -1): void {
	update(circle.radius, circle.shift + direction);
}

// The shift is counted in dots, so it scales with them and the circle keeps its depth on screen.
function changeDotSize(direction: 1 | -1): void {
	const next = Math.min(DOT_SIZE_LIMITS.max, Math.max(DOT_SIZE_LIMITS.min, dotSize + direction));
	if (next !== dotSize) {
		dotSize = next;
		update(circle.radius, circle.shift);
	}
}

function reshuffle(): void {
	stereogram.reshuffle();
	update(circle.radius, circle.shift);
}

function exit(): void {
	history.end();
	leaveFor(SETTINGS_URL);
}

function wireHoldButton(button: HTMLButtonElement, action: () => void): void {
	let timer = 0;
	const release = () => window.clearTimeout(timer);
	const repeat = () => {
		action();
		timer = window.setTimeout(repeat, REPEAT_MS);
	};

	button.addEventListener("pointerdown", (event) => {
		event.preventDefault();
		button.setPointerCapture(event.pointerId);
		release();
		action();
		timer = window.setTimeout(repeat, REPEAT_DELAY_MS);
	});
	button.addEventListener("pointerup", release);
	button.addEventListener("pointercancel", release);
	button.addEventListener("lostpointercapture", release);
	button.addEventListener("contextmenu", (event) => event.preventDefault());
}

function init(): void {
	applyColorVariables(el("vb-root"), settings);
	document.documentElement.classList.add("vb-playing");

	// Holding an arrow key keeps going, using the keyboard's own repeat.
	const keys: Record<string, () => void> = {
		ArrowDown: () => shift(-1),
		ArrowLeft: () => resize(-1),
		ArrowRight: () => resize(1),
		ArrowUp: () => shift(1),
		KeyA: () => resize(-1),
		KeyD: () => resize(1),
		KeyE: () => changeDotSize(1),
		KeyQ: () => changeDotSize(-1),
		KeyR: reshuffle,
		KeyS: () => shift(-1),
		KeyW: () => shift(1),
	};
	window.addEventListener("keydown", (event) => {
		if (event.metaKey || event.ctrlKey || event.altKey) {
			return;
		}
		const action = keys[event.code];
		// Held, R would keep redrawing the dots and flicker.
		if (event.code === "KeyR" && event.repeat) {
			event.preventDefault();
		} else if (action) {
			event.preventDefault();
			action();
		} else if (event.code === "Escape") {
			exit();
		}
	});
	wireHoldButton(el("sg-smaller"), () => resize(-1));
	wireHoldButton(el("sg-bigger"), () => resize(1));
	wireHoldButton(el("sg-up"), () => shift(1));
	wireHoldButton(el("sg-down"), () => shift(-1));
	el("sg-center").addEventListener("click", () => update(circle.radius, 0));
	el("sg-configure").addEventListener("click", exit);
	new ResizeObserver(() => update(circle.radius, circle.shift)).observe(stage);
	// Shown again from Back or Forward: start fresh, with any settings changed since.
	onShownAgain(() => window.location.reload());

	el("sg-play").focus();
	update(settings.radius, 0);
	const startedAt = performance.now();
	history.begin(() => ({
		durationMs: performance.now() - startedAt,
		stats: { furthestLeft: signed(furthestLeft), furthestRight: signed(furthestRight) },
	}));
}

init();
