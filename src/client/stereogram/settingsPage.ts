// The settings page shared by the random dot stereogram exercises: colours, calibration, sizes, an example and past
// sessions. Each exercise passes in its own settings and fields.

import { CalibrationTarget } from "../vision-common/calibration";
import { IColorSettings, parseHex } from "../vision-common/color";
import { createColorPanel } from "../vision-common/colorPanel";
import { el } from "../vision-common/dom";
import { IHistoryColumn, SessionHistory } from "../vision-common/history";
import { onShownAgain } from "../vision-common/navigation";
import { DotField, paintDots, Stereogram } from "./stereogram";

export interface IStereogramPageSettings extends IColorSettings {
	dotSize: number;
	radius: number;
}

export interface ISettingsPage<T extends IStereogramPageSettings> {
	defaults: Readonly<T>;
	exerciseUrl: string;
	historyActivity: string;
	historyColumns: readonly IHistoryColumn[];
	load: () => T;
	numberFields: readonly (keyof T & string)[];
	// How far apart the example's two copies of the circle are, in dots each way, so the depth shows.
	previewShift: (settings: T) => number;
	sanitize: (raw: Record<string, unknown>) => T;
	save: (settings: T) => void;
}

export function setupSettingsPage<T extends IStereogramPageSettings>(page: ISettingsPage<T>): void {
	const root = el("vb-root");
	const form = el<HTMLFormElement>("sg-form");
	const previewWrap = el("sg-preview");
	const previewCanvas = el<HTMLCanvasElement>("sg-preview-canvas");

	let settings = page.load();
	const preview = new Stereogram();
	const calibrationCanvas = document.createElement("canvas");
	let calibrationDots: DotField | null = null;

	const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;

	function writeForm(values: T): void {
		for (const name of page.numberFields) {
			field(name).value = String(values[name]);
		}
	}

	function readForm(): T {
		const raw: Record<string, unknown> = { ...colorPanel.read() };
		for (const name of page.numberFields) {
			// A half-typed number shouldn't wipe the saved value.
			raw[name] = field(name).value === "" ? settings[name] : field(name).value;
		}
		return page.sanitize(raw);
	}

	function applySettings(next: T): void {
		settings = next;
		page.save(settings);
		colorPanel.show(settings);
		renderPreview();
	}

	function renderPreview(): void {
		const styles = getComputedStyle(previewWrap);
		const width = previewWrap.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
		if (width <= 0) {
			return;
		}
		const height = Math.round(Math.min(width * 0.75, Math.max(240, window.innerHeight * 0.6)));
		const shift = page.previewShift(settings);
		// The circle as it will start, made smaller only if it wouldn't fit.
		const radius = Math.max(settings.dotSize * 2,
			Math.min(settings.radius, height / 2, width / 2 - Math.abs(shift) * settings.dotSize));
		preview.draw(previewCanvas, width, height, settings.dotSize, { radius, shift }, settings);
	}

	// Random dots in the colour being hidden, at the chosen dot size.
	function drawCalibrationPattern(container: HTMLElement, target: CalibrationTarget): void {
		if (!calibrationCanvas.isConnected) {
			container.append(calibrationCanvas);
		}
		const size = Math.min(container.clientWidth, container.clientHeight, 720);
		const count = Math.ceil(size / settings.dotSize);
		if (calibrationDots?.columns !== count) {
			calibrationDots = new DotField(count, count);
		}
		const dots = calibrationDots;
		const color = parseHex(settings[target]);
		paintDots(calibrationCanvas, size, size, settings.dotSize, settings.nativePrimaries, count, count,
			(column, row) => dots.at(column, row) ? color : null);
	}

	const colorPanel = createColorPanel({
		apply: (colors) => applySettings({ ...settings, ...colors }),
		colors: () => settings,
		defaults: page.defaults,
		drawPattern: drawCalibrationPattern,
		form,
		names: {
			colorA: { full: "the first eye's dots", short: "Color A dots" },
			colorB: { full: "the other eye's dots", short: "Color B dots" },
		},
		patternNoun: "dots",
		root,
	});

	writeForm(settings);
	applySettings(settings);
	new SessionHistory(page.historyActivity, page.historyColumns);

	form.addEventListener("input", () => applySettings(readForm()));
	form.addEventListener("change", () => writeForm(settings));
	form.addEventListener("submit", (event) => {
		event.preventDefault();
		applySettings(readForm());
		window.location.assign(page.exerciseUrl);
	});
	el("vb-reset").addEventListener("click", () => {
		writeForm(page.defaults);
		applySettings({ ...page.defaults });
	});
	// Shown again from Back or Forward. Reloading, rather than refreshing the form in place, matters: Firefox
	// empties autocomplete="off" fields as it restores a page, and the page could also save stale settings.
	onShownAgain(() => window.location.reload());
	new ResizeObserver(() => renderPreview()).observe(previewWrap);
}
