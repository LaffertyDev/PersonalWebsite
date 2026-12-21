// Calibration: tune the colours to a particular pair of glasses on a screen showing nothing else.
//
// First, for each of Color A and Color B the user looks through the lens that should hide it and
//  1. dims the colour until the leak through that lens drops below what they can see, then
//  2. if a faint shape remains, raises the background in the channel that lens passes, so the leaked light
//     matches the background and has no edge to see.
// An activity can add steps of its own after those.

import { hueOf, IColorSettings, parseHex, toHex } from "./color";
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
	extraSteps?: readonly ICalibrationStep[];
	names: Record<CalibrationTarget, ITargetNames>;
	// What the pattern is made of, e.g. "squares" or "words".
	patternNoun: string;
}

export interface ICalibrationSlider {
	isDisabled?: () => boolean;
	label: string;
	max: number;
	min: number;
	set: (value: number) => void;
	// The readout beside the slider.
	text: () => string;
	value: () => number;
}

export interface ICalibrationStep {
	drawPattern: (stage: HTMLElement) => void;
	// Trusted HTML, one entry per numbered instruction.
	instructions: string[];
	sliders: ICalibrationSlider[];
	title: string;
}

// Holding - or + waits, then steps repeatedly.
const STEP_REPEAT_DELAY_MS = 400;
const STEP_REPEAT_MS = 60;

type Lens = "red" | "green";

// A green lens blocks red light and vice versa, so a mostly-red colour is the green lens's job to hide.
function blockingLens(hex: string): Lens {
	const [r, g, b] = parseHex(hex);
	return r >= Math.max(g, b) ? "green" : "red";
}

// The background channel that shows through the blocking lens, so raising it can mask the leak.
function maskChannel(lens: Lens): 0 | 1 {
	return lens === "green" ? 1 : 0;
}

// The step that hides one colour from the lens that should block it.
function hideStep(host: ICalibrationHost, target: CalibrationTarget): ICalibrationStep {
	const { full, short } = host.names[target];
	const noun = host.patternNoun;
	// Remembered so that dimming a colour to black can't lose its hue or flip which lens it belongs to.
	const hue = hueOf(host.colors()[target], host.defaults[target]);
	const blocking = blockingLens(toHex(hue.map((c) => c * 255)));
	const seeing: Lens = blocking === "green" ? "red" : "green";
	const channel = maskChannel(blocking);
	const level = () => Math.max(...parseHex(host.colors()[target]));

	return {
		drawPattern: (stage) => host.drawPattern(stage, target),
		instructions: [
			`Cover or close the eye behind the <strong>${seeing}</strong> lens, so you only look through the <strong>${blocking}</strong> lens.`,
			`Lower <em>${short} brightness</em> until the ${noun} disappear.`,
			`If a faint shape is still there, raise <em>Background ${blocking}</em> until the ${noun} blend into the background.`,
			`Open both eyes: the ${seeing}-lens eye should still see the ${noun} clearly. If they're too faint, raise the brightness and use more background instead.`,
		],
		sliders: [
			{
				label: `${short} brightness`,
				max: 255,
				min: 0,
				set: (value) => host.apply({ ...host.colors(), [target]: toHex(hue.map((c) => c * value)) }),
				text: () => `${Math.round(level() / 2.55)}% (${host.colors()[target]})`,
				value: level,
			},
			{
				label: `Background ${blocking}`,
				max: 160,
				min: 0,
				set: (value) => {
					const background = parseHex(host.colors().colorD);
					background[channel] = value;
					host.apply({ ...host.colors(), colorD: toHex(background) });
				},
				text: () => `${parseHex(host.colors().colorD)[channel]} (${host.colors().colorD})`,
				value: () => parseHex(host.colors().colorD)[channel],
			},
		],
		title: `hide ${full} (${target === "colorA" ? "Color A" : "Color B"}) from the ${blocking} lens`,
	};
}

export function createCalibration(host: ICalibrationHost): { open: () => void } {
	const overlay = el("vb-cal");
	const stage = el("vb-cal-stage");
	const title = el("vb-cal-step");
	const instructions = el("vb-cal-instructions");
	const sliderBox = el("vb-cal-sliders");
	const backButton = el<HTMLButtonElement>("vb-cal-back");
	const nextButton = el<HTMLButtonElement>("vb-cal-next");

	const stepCount = 2 + (host.extraSteps?.length ?? 0);
	let index = 0;
	let step: ICalibrationStep | null = null;
	let snapshot: IColorSettings = host.colors();

	function draw(): void {
		if (!overlay.hidden) {
			step?.drawPattern(stage);
		}
	}

	// Moves the slider one notch. Some values round, so it keeps going until the value actually changes.
	function nudge(slider: ICalibrationSlider, direction: 1 | -1): void {
		const start = slider.value();
		for (let target = start + direction; target >= slider.min && target <= slider.max; target += direction) {
			slider.set(target);
			if (slider.value() !== start) {
				break;
			}
		}
		refreshAll();
		draw();
	}

	// A - or + button. Holding it down keeps stepping, like a held key.
	function stepButton(slider: ICalibrationSlider, direction: 1 | -1): HTMLButtonElement {
		const button = document.createElement("button");
		button.type = "button";
		button.className = "vb-cal-step-btn";
		button.textContent = direction > 0 ? "+" : "−";
		button.setAttribute("aria-label", `${direction > 0 ? "Raise" : "Lower"} ${slider.label}`);

		let timer = 0;
		const stop = () => window.clearTimeout(timer);
		const repeat = () => {
			nudge(slider, direction);
			timer = window.setTimeout(repeat, STEP_REPEAT_MS);
		};
		button.addEventListener("pointerdown", (event) => {
			event.preventDefault();
			button.setPointerCapture(event.pointerId);
			stop();
			nudge(slider, direction);
			timer = window.setTimeout(repeat, STEP_REPEAT_DELAY_MS);
		});
		button.addEventListener("pointerup", stop);
		button.addEventListener("pointercancel", stop);
		button.addEventListener("lostpointercapture", stop);
		button.addEventListener("contextmenu", (event) => event.preventDefault());
		// Keyboard presses arrive as clicks with no pointer behind them.
		button.addEventListener("click", (event) => {
			if (event.detail === 0) {
				nudge(slider, direction);
			}
		});
		return button;
	}

	function buildSlider(slider: ICalibrationSlider): { refresh: () => void; row: HTMLElement } {
		const row = document.createElement("div");
		row.className = "vb-slider vb-cal-slider";
		const heading = document.createElement("div");
		heading.className = "vb-cal-slider-name";
		const name = document.createElement("span");
		name.textContent = slider.label;
		const readout = document.createElement("output");
		heading.append(name, readout);
		const range = document.createElement("input");
		range.type = "range";
		range.min = String(slider.min);
		range.max = String(slider.max);
		range.setAttribute("aria-label", slider.label);
		const lower = stepButton(slider, -1);
		const raise = stepButton(slider, 1);
		row.append(lower, heading, raise, range);

		const refresh = () => {
			const disabled = slider.isDisabled?.() ?? false;
			const value = slider.value();
			range.disabled = disabled;
			range.value = String(value);
			lower.disabled = disabled || value <= slider.min;
			raise.disabled = disabled || value >= slider.max;
			readout.textContent = slider.text();
		};
		range.addEventListener("input", () => {
			slider.set(Number(range.value));
			// One slider can affect another's value, so update them all.
			refreshAll();
			draw();
		});
		return { refresh, row };
	}

	let refreshers: (() => void)[] = [];
	function refreshAll(): void {
		refreshers.forEach((refresh) => refresh());
	}

	function showStep(next: number): void {
		index = next;
		// Built on arrival, because an earlier step may have changed the colours.
		step = index === 0 ? hideStep(host, "colorA")
			: index === 1 ? hideStep(host, "colorB")
				: host.extraSteps?.[index - 2] ?? null;
		if (!step) {
			return;
		}

		title.textContent = `Step ${index + 1} of ${stepCount}: ${step.title}`;
		instructions.innerHTML = step.instructions.map((line) => `<li>${line}</li>`).join("");
		const sliders = step.sliders.map(buildSlider);
		sliderBox.replaceChildren(...sliders.map(({ row }) => row));
		refreshers = sliders.map(({ refresh }) => refresh);
		refreshAll();

		backButton.disabled = index === 0;
		nextButton.textContent = index === stepCount - 1 ? "Done" : "Next";
		draw();
	}

	function close(keep: boolean): void {
		if (!keep) {
			host.apply(snapshot);
		}
		overlay.hidden = true;
		host.close();
	}

	backButton.addEventListener("click", () => showStep(Math.max(0, index - 1)));
	nextButton.addEventListener("click", () => {
		if (index === stepCount - 1) {
			close(true);
		} else {
			showStep(index + 1);
		}
	});
	el("vb-cal-cancel").addEventListener("click", () => close(false));
	window.addEventListener("keydown", (event) => {
		if (!overlay.hidden && event.key === "Escape") {
			close(true);
		}
	});
	new ResizeObserver(draw).observe(stage);

	return {
		open: () => {
			snapshot = host.colors();
			overlay.hidden = false;
			showStep(0);
			overlay.focus();
		},
	};
}
