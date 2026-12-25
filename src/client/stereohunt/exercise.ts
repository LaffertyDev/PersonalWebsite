// Hunt: a circle hidden in a random dot stereogram, somewhere on screen. Click it to score; each find brings new dots
// and a new place. A circle only scores if the first click finds it, but it must still be found to move on.
//
// The controls are the stereogram exercise's, from controls.ts.

import { applyColorVariables } from "../vision-common/color";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { leaveFor, onShownAgain } from "../vision-common/navigation";
import { clamp, MIN_RADIUS_DOTS, signed, wireControls } from "../stereogram/controls";
import { DOT_SIZE_LIMITS } from "../stereogram/settings";
import { ICircle, Stereogram } from "../stereogram/stereogram";
import { HISTORY_ACTIVITY, HISTORY_COLUMNS, IHuntSettings, loadSettings, SETTINGS_URL } from "./settings";

// The pulse that marks a find.
const PULSE_MS = 500;
const PULSE_GROWTH = 0.25;

const stage = el("sg-stage");
const canvas = el<HTMLCanvasElement>("sg-canvas");

const settings: IHuntSettings = loadSettings();
const stereogram = new Stereogram();
// Starts at the saved settings; the controls change them for this session only.
let dotSize = settings.dotSize;
const circle: Required<ICircle> = { radius: settings.radius, shift: settings.shift, x: 0, y: 0 };

let score = 0;
let found = 0;
let misses = 0;
// A miss on this circle means finding it won't score.
let missedThisOne = false;
// While the pulse plays, clicks are ignored.
let pulseStartedAt: number | null = null;

const history = new SessionHistory(HISTORY_ACTIVITY, HISTORY_COLUMNS);

function width(): number {
	return stage.clientWidth;
}

function height(): number {
	return stage.clientHeight;
}

// How far from its centre each eye's copy of the circle reaches sideways, in pixels.
function reach(): number {
	return circle.radius + Math.abs(circle.shift) * dotSize;
}

// Keeps both copies of the circle wholly on screen: shrinks it if it can't fit, then moves it back inside.
function fit(): void {
	const minRadius = MIN_RADIUS_DOTS * dotSize;
	circle.radius = Math.max(minRadius, Math.min(circle.radius, height() / 2, width() / 2));
	const maxShift = Math.max(0, Math.floor((width() / 2 - circle.radius) / dotSize));
	circle.shift = clamp(circle.shift, { max: maxShift, min: -maxShift });
	circle.x = clamp(circle.x, { max: width() - reach(), min: reach() });
	circle.y = clamp(circle.y, { max: height() - circle.radius, min: circle.radius });
}

// Somewhere new that fits the whole circle.
function place(): void {
	const random = (min: number, max: number) => min + Math.random() * Math.max(0, max - min);
	circle.x = random(reach(), width() - reach());
	circle.y = random(circle.radius, height() - circle.radius);
}

function draw(radius = circle.radius): void {
	stereogram.draw(canvas, width(), height(), dotSize, { ...circle, radius }, settings);
}

function update(): void {
	fit();
	if (pulseStartedAt === null) {
		draw();
	}
	el("sg-score").textContent = `${score}`;
	el("sg-misses").textContent = `${misses}`;
	el("sg-radius").textContent = `${Math.round(circle.radius)}`;
	el("sg-dot-size").textContent = `${dotSize}`;
	el("sg-shift").textContent = signed(circle.shift);
}

// New dots, somewhere new.
function next(): void {
	stereogram.reshuffle();
	missedThisOne = false;
	place();
	update();
}

function pulse(time: number): void {
	const startedAt = pulseStartedAt ?? time;
	const progress = (time - startedAt) / PULSE_MS;
	if (progress >= 1) {
		pulseStartedAt = null;
		next();
		return;
	}
	draw(circle.radius * (1 + PULSE_GROWTH * Math.sin(Math.PI * progress)));
	requestAnimationFrame(pulse);
}

function click(event: PointerEvent): void {
	if (pulseStartedAt !== null || !event.isPrimary) {
		return;
	}
	const box = stage.getBoundingClientRect();
	const distance = Math.hypot(event.clientX - box.left - circle.x, event.clientY - box.top - circle.y);
	// A dot's leeway, since the edge is only as sharp as the dots.
	if (distance > circle.radius + dotSize) {
		misses++;
		missedThisOne = true;
		update();
		return;
	}

	found++;
	if (!missedThisOne) {
		score++;
	}
	update();
	pulseStartedAt = performance.now();
	requestAnimationFrame(pulse);
}

function exit(): void {
	history.end();
	leaveFor(SETTINGS_URL);
}

function init(): void {
	applyColorVariables(el("vb-root"), settings);
	document.documentElement.classList.add("vb-playing");

	wireControls({
		// The shift is counted in dots, so it scales with them and the circle keeps its depth on screen.
		changeDotSize: (direction) => {
			dotSize = clamp(dotSize + direction, DOT_SIZE_LIMITS);
			update();
		},
		exit,
		reshuffle: () => {
			stereogram.reshuffle();
			update();
		},
		// One press: a dot's worth of size or shift.
		resize: (direction) => {
			circle.radius += direction * dotSize;
			update();
		},
		shift: (direction) => {
			circle.shift += direction;
			update();
		},
	});
	stage.addEventListener("pointerdown", click);
	new ResizeObserver(() => update()).observe(stage);
	// Shown again from Back or Forward: start fresh, with any settings changed since.
	onShownAgain(() => window.location.reload());

	el("sg-play").focus();
	fit();
	place();
	update();
	const startedAt = performance.now();
	history.begin(() => ({ durationMs: performance.now() - startedAt, stats: { found, misses, score } }));
}

init();
