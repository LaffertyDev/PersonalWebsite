// The colour controls shared by the red/green activities: pickers, typed values, swap, pure primaries, calibration.
// Markup comes from the vision-colors and vision-calibration partials, inside the activity's own <form>.

import { CalibrationTarget, createCalibration, ICalibrationStep, ITargetNames } from "./calibration";
import { COLOR_FIELDS, IColorSettings, IPalette, nativePrimariesAvailable, parseColorText, toPalette } from "./color";
import { el } from "./dom";

export interface IColorPanelHost {
	// Save and redraw. Expected to call show() with the result.
	apply: (next: IColorSettings) => void;
	colors: () => IColorSettings;
	defaults: IColorSettings;
	drawPattern: (stage: HTMLElement, target: CalibrationTarget) => void;
	// Calibration steps particular to this activity, shown after the shared ones.
	extraSteps?: readonly ICalibrationStep[];
	form: HTMLFormElement;
	names: Record<CalibrationTarget, ITargetNames>;
	onCalibrateClose?: () => void;
	onCalibrateOpen?: () => void;
	patternNoun: string;
	// Receives the painted colours as --vb-a..d.
	root: HTMLElement;
}

export interface IColorPanel {
	read: () => IColorSettings;
	// Updates the controls and CSS variables, and returns the colours to paint with.
	show: (colors: IColorSettings) => IPalette;
}

export function createColorPanel(host: IColorPanelHost): IColorPanel {
	const native = host.form.elements.namedItem("nativePrimaries") as HTMLInputElement;

	function picker(name: string): HTMLInputElement {
		return host.form.elements.namedItem(name) as HTMLInputElement;
	}

	function hexField(name: string): HTMLInputElement {
		return host.form.querySelector(`[data-hex-for="${name}"]`) as HTMLInputElement;
	}

	// An activity can leave out a colour it doesn't use, which then keeps its saved value.
	const fields = COLOR_FIELDS.filter((name) => host.form.elements.namedItem(name) !== null);

	function read(): IColorSettings {
		const colors: IColorSettings = { ...host.colors(), nativePrimaries: native.checked };
		for (const name of fields) {
			colors[name] = picker(name).value;
		}
		return colors;
	}

	function show(colors: IColorSettings): IPalette {
		const paint = toPalette(colors);
		host.root.style.setProperty("--vb-a", paint.colorA);
		host.root.style.setProperty("--vb-b", paint.colorB);
		host.root.style.setProperty("--vb-c", paint.colorC);
		host.root.style.setProperty("--vb-d", paint.colorD);

		native.checked = colors.nativePrimaries;
		for (const name of fields) {
			picker(name).value = colors[name];
			const text = hexField(name);
			// Leave the box alone while someone is typing in it.
			if (document.activeElement !== text) {
				text.value = colors[name];
				text.classList.remove("vb-hex-invalid");
			}
		}
		return paint;
	}

	for (const name of fields) {
		const text = hexField(name);
		const commit = () => {
			text.value = host.colors()[name];
			text.classList.remove("vb-hex-invalid");
		};

		// Runs before the form-level input listener, which then saves and redraws.
		text.addEventListener("input", () => {
			const parsed = parseColorText(text.value);
			text.classList.toggle("vb-hex-invalid", parsed === null && text.value.trim() !== "");
			if (parsed) {
				picker(name).value = parsed;
			}
		});
		text.addEventListener("focus", () => text.select());
		text.addEventListener("blur", commit);
		text.addEventListener("keydown", (event) => {
			// Enter confirms the colour instead of submitting the form and starting the activity.
			if (event.key === "Enter") {
				event.preventDefault();
				text.blur();
			} else if (event.key === "Escape") {
				commit();
				text.blur();
			}
		});
	}

	el("vb-native-note").textContent = nativePrimariesAvailable()
		? "Your screen is wide-colour, so this keeps red from lighting green subpixels and green from lighting red ones."
		: "Not available on this screen or browser, so colours are drawn normally.";

	el("vb-swap").addEventListener("click", () => {
		const colors = host.colors();
		host.apply({ ...colors, colorA: colors.colorB, colorB: colors.colorA });
	});

	const calibration = createCalibration({
		apply: host.apply,
		close: () => {
			document.documentElement.classList.remove("vb-playing");
			host.onCalibrateClose?.();
		},
		colors: host.colors,
		defaults: host.defaults,
		drawPattern: host.drawPattern,
		extraSteps: host.extraSteps,
		names: host.names,
		patternNoun: host.patternNoun,
	});
	el("vb-calibrate").addEventListener("click", () => {
		document.documentElement.classList.add("vb-playing");
		host.onCalibrateOpen?.();
		calibration.open();
	});

	return { read, show };
}
