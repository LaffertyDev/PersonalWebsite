// Calibration: tune the colours to a particular pair of glasses, one lens at a time.
//
// For each of Color A and Color B the user looks through the lens that should hide it and
//  1. dims the colour until the leak through that lens drops below what they can see, then
//  2. if a faint shape remains, raises the background in the channel that lens passes, so the leaked light
//     matches the background and has no edge to see.

import { IColorSettings, parseHex, Rgb, toHex } from "./color";
import { el } from "./dom";

export type CalibrationTarget = "colorA" | "colorB";

export interface ITargetNames {
	// Mid-sentence, e.g. "the falling piece".
	full: string;
	// Slider label, e.g. "Falling piece".
	short: string;
}

// What an activity supplies; the markup is the vision-calibration partial.
export interface ICalibrationHost {
	apply: (next: IColorSettings) => void;
	close: () => void;
	colors: () => IColorSettings;
	defaults: IColorSettings;
	// Fills the stage with a test pattern in the target colour. Called again on every change and resize.
	drawPattern: (stage: HTMLElement, target: CalibrationTarget) => void;
	names: Record<CalibrationTarget, ITargetNames>;
	// What the pattern is made of, e.g. "squares" or "words".
	patternNoun: string;
}

type Lens = "red" | "green";

const STEPS: readonly CalibrationTarget[] = ["colorA", "colorB"];

// A green lens blocks red light and vice versa, so a mostly-red colour is the green lens's job to hide.
function blockingLens(hex: string): Lens {
	const [r, g, b] = parseHex(hex);
	return r >= Math.max(g, b) ? "green" : "red";
}

// The background channel that shows through the blocking lens, so raising it can mask the leak.
function maskChannel(lens: Lens): 0 | 1 {
	return lens === "green" ? 1 : 0;
}

// The colour's hue with its brightest channel at 1, so a brightness slider keeps the hue.
function hueOf(hex: string, fallback: string): Rgb {
	let rgb = parseHex(hex);
	if (Math.max(...rgb) === 0) {
		rgb = parseHex(fallback);
	}
	const peak = Math.max(...rgb);
	return rgb.map((c) => c / peak) as Rgb;
}

export function createCalibration(host: ICalibrationHost): { open: () => void } {
	const overlay = el<HTMLElement>("vb-cal");
	const stage = el<HTMLElement>("vb-cal-stage");
	const stepOut = el<HTMLElement>("vb-cal-step");
	const instructions = el<HTMLElement>("vb-cal-instructions");
	const brightness = el<HTMLInputElement>("vb-cal-bright");
	const brightnessLabel = el<HTMLElement>("vb-cal-bright-label");
	const brightnessOut = el<HTMLOutputElement>("vb-cal-bright-out");
	const background = el<HTMLInputElement>("vb-cal-bg");
	const backgroundLabel = el<HTMLElement>("vb-cal-bg-label");
	const backgroundOut = el<HTMLOutputElement>("vb-cal-bg-out");
	const backButton = el<HTMLButtonElement>("vb-cal-back");
	const nextButton = el<HTMLButtonElement>("vb-cal-next");

	let step = 0;
	let snapshot: IColorSettings = host.colors();
	const hues: Record<CalibrationTarget, Rgb> = { colorA: [1, 0, 0], colorB: [0, 1, 0] };

	function target(): CalibrationTarget {
		return STEPS[step];
	}

	// Judged from the hue, so dimming a colour to black can't flip which lens it belongs to.
	function lens(): Lens {
		return blockingLens(toHex(hues[target()].map((c) => c * 255)));
	}

	function draw(): void {
		if (overlay.hidden) {
			return;
		}

		host.drawPattern(stage, target());
	}

	function showStep(): void {
		const s = host.colors();
		const t = target();
		const blocking = lens();
		const seeing: Lens = blocking === "green" ? "red" : "green";
		const channel = maskChannel(blocking);

		stepOut.textContent = `Step ${step + 1} of ${STEPS.length}: hide ${host.names[t].full} (${t === "colorA" ? "Color A" : "Color B"}) from the ${blocking} lens`;
		instructions.innerHTML = [
			`Cover or close the eye behind the <strong>${seeing}</strong> lens, so you only look through the <strong>${blocking}</strong> lens.`,
			`Lower <em>${host.names[t].short} brightness</em> until the ${host.patternNoun} disappear.`,
			`If a faint shape is still there, raise <em>Background ${blocking}</em> until the ${host.patternNoun} blend into the background.`,
			`Open both eyes: the ${seeing}-lens eye should still see the ${host.patternNoun} clearly. If they're too faint, raise the brightness and use more background instead.`,
		].map((line) => `<li>${line}</li>`).join("");

		brightnessLabel.textContent = `${host.names[t].short} brightness`;
		brightness.value = String(Math.max(...parseHex(s[t])));
		backgroundLabel.textContent = `Background ${blocking}`;
		background.value = String(parseHex(s.colorD)[channel]);
		updateOutputs();

		backButton.disabled = step === 0;
		nextButton.textContent = step === STEPS.length - 1 ? "Done" : "Next";
		draw();
	}

	function updateOutputs(): void {
		const s = host.colors();
		brightnessOut.textContent = `${Math.round(Number(brightness.value) / 2.55)}% (${s[target()]})`;
		backgroundOut.textContent = `${background.value} (${s.colorD})`;
	}

	function onSlider(): void {
		const s = host.colors();
		const t = target();
		const level = Number(brightness.value);
		const backgroundRgb = parseHex(s.colorD);
		backgroundRgb[maskChannel(lens())] = Number(background.value);

		host.apply({
			...s,
			[t]: toHex(hues[t].map((c) => c * level)),
			colorD: toHex(backgroundRgb),
		});
		updateOutputs();
		draw();
	}

	function close(keep: boolean): void {
		if (!keep) {
			host.apply(snapshot);
		}
		overlay.hidden = true;
		host.close();
	}

	brightness.addEventListener("input", onSlider);
	background.addEventListener("input", onSlider);
	backButton.addEventListener("click", () => {
		step = Math.max(0, step - 1);
		showStep();
	});
	nextButton.addEventListener("click", () => {
		if (step === STEPS.length - 1) {
			close(true);
		} else {
			step++;
			showStep();
		}
	});
	el<HTMLButtonElement>("vb-cal-cancel").addEventListener("click", () => close(false));
	window.addEventListener("keydown", (event) => {
		if (!overlay.hidden && event.key === "Escape") {
			close(true);
		}
	});
	new ResizeObserver(draw).observe(stage);

	return {
		open: () => {
			snapshot = host.colors();
			hues.colorA = hueOf(snapshot.colorA, host.defaults.colorA);
			hues.colorB = hueOf(snapshot.colorB, host.defaults.colorB);
			step = 0;
			overlay.hidden = false;
			showStep();
			overlay.focus();
		},
	};
}
