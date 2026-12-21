// The Worth 4 dot exercise itself, using the settings saved on the settings page.

import { applyColorVariables } from "../vision-common/color";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { leaveFor, onShownAgain } from "../vision-common/navigation";
import { drawDots, prepareCanvas } from "./dots";
import { HISTORY_ACTIVITY, HISTORY_COLUMNS, IDotSettings, loadSettings, SETTINGS_URL } from "./settings";

// Held touch buttons wait, then repeat, like a held key.
const REPEAT_DELAY_MS = 350;
const REPEAT_MS = 50;

const stage = el("w4-stage");
const stageCanvas = el<HTMLCanvasElement>("w4-canvas");

const settings: IDotSettings = loadSettings();
// Colour A's distance from the centre in pixels, negative to the left. Colour B is always the mirror image.
let offset = 0;
// The furthest colour A went each way this session.
let furthestLeft = 0;
let furthestRight = 0;

const history = new SessionHistory(HISTORY_ACTIVITY, HISTORY_COLUMNS);

function signed(value: number): string {
	return value === 0 ? "0" : value > 0 ? `+${value}` : `−${-value}`;
}

function render(): void {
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
	furthestLeft = Math.min(furthestLeft, offset);
	furthestRight = Math.max(furthestRight, offset);
	render();
}

function exit(): void {
	history.end();
	leaveFor(SETTINGS_URL);
}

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

function init(): void {
	applyColorVariables(el("vb-root"), settings);
	document.documentElement.classList.add("vb-playing");

	// Holding an arrow key keeps moving, using the keyboard's own repeat.
	window.addEventListener("keydown", (event) => {
		if (event.metaKey || event.ctrlKey || event.altKey) {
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
	// Shown again from Back or Forward: start fresh, with any settings changed since.
	onShownAgain(() => window.location.reload());

	el("w4-play").focus();
	moveTo(0);
	const startedAt = performance.now();
	history.begin(() => ({
		durationMs: performance.now() - startedAt,
		stats: { furthestLeft: signed(furthestLeft), furthestRight: signed(furthestRight) },
	}));
}

init();
