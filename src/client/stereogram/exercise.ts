// The random dot stereogram exercise itself, using the settings saved on the settings page. The controls are in
// controls.ts, shared with the Hunt exercise.

import { applyColorVariables } from "../vision-common/color";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { leaveFor, onShownAgain } from "../vision-common/navigation";
import { clamp, MIN_RADIUS_DOTS, signed, wireControls } from "./controls";
import { DOT_SIZE_LIMITS, HISTORY_ACTIVITY, HISTORY_COLUMNS, IStereogramSettings, loadSettings, SETTINGS_URL } from "./settings";
import { ICircle, Stereogram } from "./stereogram";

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

// Keeps both copies of the circle wholly on screen, shrinking it first if it can't fit.
function fit(radius: number, shift: number): ICircle {
	const halfWidth = stage.clientWidth / 2;
	const halfHeight = stage.clientHeight / 2;
	const fitted = Math.max(MIN_RADIUS_DOTS * dotSize, Math.min(radius, halfWidth, halfHeight));
	const maxShift = Math.max(0, Math.floor((halfWidth - fitted) / dotSize));
	return { radius: fitted, shift: clamp(shift, { max: maxShift, min: -maxShift }) };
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
			update(circle.radius, circle.shift);
		},
		exit,
		reshuffle: () => {
			stereogram.reshuffle();
			update(circle.radius, circle.shift);
		},
		// One press: a dot's worth of size or shift.
		resize: (direction) => update(circle.radius + direction * dotSize, circle.shift),
		shift: (direction) => update(circle.radius, circle.shift + direction),
	});
	el("sg-center").addEventListener("click", () => update(circle.radius, 0));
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
