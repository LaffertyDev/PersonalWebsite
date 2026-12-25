// The controls shared by the random dot stereogram exercises, on the keyboard and on touch screens.
//
// Left and right arrows (or A and D) make the circle smaller and bigger; up and down (or W and S) shift the two eyes'
// copies of it apart, one way or the other, which moves it nearer or further in depth. Q and E make the dots smaller
// and bigger, R draws new random dots and Escape leaves.

import { el } from "../vision-common/dom";
import { IRange } from "../vision-common/numbers";

// Held touch buttons wait, then repeat, like a held key.
const REPEAT_DELAY_MS = 350;
const REPEAT_MS = 50;
// The smallest circle, in dots across its radius.
export const MIN_RADIUS_DOTS = 2;

export interface IControlActions {
	changeDotSize: (direction: 1 | -1) => void;
	exit: () => void;
	reshuffle: () => void;
	resize: (direction: 1 | -1) => void;
	shift: (direction: 1 | -1) => void;
}

export function signed(value: number): string {
	return value === 0 ? "0" : value > 0 ? `+${value}` : `−${-value}`;
}

export function clamp(value: number, { max, min }: IRange): number {
	return Math.min(max, Math.max(min, value));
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

// Wires the keys, the touch buttons (sg-smaller, sg-bigger, sg-up, sg-down) and the Exit button (sg-configure).
export function wireControls(actions: IControlActions): void {
	// Holding a key keeps going, using the keyboard's own repeat.
	const keys: Record<string, () => void> = {
		ArrowDown: () => actions.shift(-1),
		ArrowLeft: () => actions.resize(-1),
		ArrowRight: () => actions.resize(1),
		ArrowUp: () => actions.shift(1),
		Escape: actions.exit,
		KeyA: () => actions.resize(-1),
		KeyD: () => actions.resize(1),
		KeyE: () => actions.changeDotSize(1),
		KeyQ: () => actions.changeDotSize(-1),
		KeyR: actions.reshuffle,
		KeyS: () => actions.shift(-1),
		KeyW: () => actions.shift(1),
	};
	window.addEventListener("keydown", (event) => {
		const action = keys[event.code];
		if (!action || event.metaKey || event.ctrlKey || event.altKey) {
			return;
		}
		event.preventDefault();
		// Held, R would keep redrawing the dots and flicker.
		if (!(event.repeat && (event.code === "KeyR" || event.code === "Escape"))) {
			action();
		}
	});
	wireHoldButton(el("sg-smaller"), () => actions.resize(-1));
	wireHoldButton(el("sg-bigger"), () => actions.resize(1));
	wireHoldButton(el("sg-up"), () => actions.shift(1));
	wireHoldButton(el("sg-down"), () => actions.shift(-1));
	el("sg-configure").addEventListener("click", actions.exit);
}
