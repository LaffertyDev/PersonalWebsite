// The Vision Reader settings page: the text, colours, calibration, reading options, a preview and past sessions.

import { CalibrationTarget, ICalibrationSlider, ICalibrationStep } from "../vision-common/calibration";
import { combinedColor } from "../vision-common/color";
import { createColorPanel } from "../vision-common/colorPanel";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { onShownAgain } from "../vision-common/navigation";
import { brightnessOf, followNormalText, greenWords, blueIn, withBlue, withBrightness } from "./balance";
import { loadIndex, loadPaper, paperLabel } from "./library";
import { applyTextStyle, DEFAULT_SETTINGS, EXERCISE_URL, HISTORY_ACTIVITY, HISTORY_COLUMNS, IReaderSettings, loadOwnText, loadSettings, OWN_TEXT, sanitizeSettings, saveOwnText, saveSettings } from "./settings";
import { renderText } from "./words";


const PREVIEW_CHARACTERS = 500;
const PREVIEW_SEED = 7;
const SAMPLE_TEXT = "This is how your text will look. Some words are drawn for one eye, some for the other, and the rest for both."
	+ "\n\nWith your glasses on and both eyes open, you should be able to read every word. If there are gaps in the sentence, one eye is being ignored.";

const root = el("vb-root");
const form = el<HTMLFormElement>("vr-form");
const sourceSelect = el<HTMLSelectElement>("vr-source");
const textBox = el<HTMLTextAreaElement>("vr-input");
const message = el("vr-message");
const preview = el("vr-preview");


const NUMBER_FIELDS = ["fontSize", "lineHeight", "coloredShare"] as const;

let settings: IReaderSettings = loadSettings();
// Counts text loads, so a slow download can't overwrite a later choice.
let loadId = 0;

const calibrationText = document.createElement("div");
calibrationText.className = "vr-text vr-cal-text";

const colorPanel = createColorPanel({
	apply: (colors) => applySettings({ ...settings, ...colors }),
	colors: () => settings,
	defaults: DEFAULT_SETTINGS,
	drawPattern: drawCalibrationPattern,
	extraSteps: [matchStep()],
	form,
	names: {
		colorA: { full: "the first eye's words", short: "Color A words" },
		colorB: { full: "the other eye's words", short: "Color B words" },
	},
	patternNoun: "words",
	root,
});

function field(name: string): HTMLInputElement | HTMLSelectElement {
	return form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
}

// ---------- Configure screen ----------

function writeForm(values: IReaderSettings): void {
	for (const name of NUMBER_FIELDS) {
		field(name).value = String(values[name]);
	}
	field("font").value = values.font;
	(field("bold") as HTMLInputElement).checked = values.bold;
}

function readForm(): IReaderSettings {
	const raw: Record<string, unknown> = { ...colorPanel.read(), bold: (field("bold") as HTMLInputElement).checked, font: field("font").value, normalLevel: settings.normalLevel, source: settings.source };
	for (const name of NUMBER_FIELDS) {
		// A half-typed number shouldn't wipe the saved value.
		raw[name] = field(name).value === "" ? settings[name] : field(name).value;
	}
	return sanitizeSettings(raw);
}

function applySettings(next: IReaderSettings): void {
	settings = followNormalText(settings, next);
	saveSettings(settings);
	colorPanel.show(settings);
	applyTextStyle(root, settings);
	el("vr-share-out").textContent = `${settings.coloredShare}%`;
	renderPreview();
}

function renderPreview(): void {
	const start = textBox.value.trim().slice(0, PREVIEW_CHARACTERS);
	renderText(preview, start || SAMPLE_TEXT, settings.coloredShare, PREVIEW_SEED);
}

// All the words in the colour being hidden, at no less than headline size so any leak is easy to spot.
function drawCalibrationPattern(stage: HTMLElement, target: CalibrationTarget): void {
	stage.replaceChildren(calibrationText);
	calibrationText.textContent = SAMPLE_TEXT.replace(/\s+/g, " ");
	calibrationText.classList.toggle("vr-a", target === "colorA");
	calibrationText.classList.toggle("vr-b", target === "colorB");
}

// Mixed text as it'll be read, for comparing the three kinds of word side by side.
function drawMatchPattern(stage: HTMLElement): void {
	stage.replaceChildren(calibrationText);
	calibrationText.classList.remove("vr-a", "vr-b");
	renderText(calibrationText, SAMPLE_TEXT, 67, PREVIEW_SEED);
}

// Lenses rarely pass the same amount of light, so once each colour is hidden from the wrong eye, even them out.
function matchStep(): ICalibrationStep {
	const percentSlider = (label: string, min: number, value: () => number, set: (value: number) => void): ICalibrationSlider =>
		({ label, max: 100, min, set, text: () => `${value()}%`, value });
	const blue = percentSlider("Blue added to green words", 0, () => {
		const green = greenWords(settings);
		return green ? blueIn(settings[green]) : 0;
	}, (value) => {
		const green = greenWords(settings);
		if (green) {
			applySettings({ ...settings, [green]: withBlue(settings[green], value) });
		}
	});

	return {
		drawPattern: drawMatchPattern,
		instructions: [
			"Open <strong>both eyes</strong> and compare the words.",
			"Leave the dimmest words alone and turn the brighter ones down until they match. Normal text follows along.",
			"If it's all too dark now, raise <em>Blue added to green words</em>. Some green lenses let blue through.",
			"If you added blue, close the eye behind the <strong>green</strong> lens. If you can see the green words, turn the blue back down.",
		],
		sliders: [
			percentSlider("Color A words", 10, () => brightnessOf(settings.colorA),
				(value) => applySettings({ ...settings, colorA: withBrightness(settings.colorA, value) })),
			percentSlider("Color B words", 10, () => brightnessOf(settings.colorB),
				(value) => applySettings({ ...settings, colorB: withBrightness(settings.colorB, value) })),
			percentSlider("Normal text", 10, () => settings.normalLevel,
				(value) => applySettings({ ...settings, colorC: combinedColor(settings, value), normalLevel: value })),
			{ ...blue, isDisabled: () => greenWords(settings) === null },
		],
		title: "match the brightness",
	};
}

async function chooseSource(source: string): Promise<void> {
	const id = ++loadId;
	settings = { ...settings, source };
	saveSettings(settings);
	sourceSelect.value = source;
	message.textContent = "";

	if (source === OWN_TEXT) {
		textBox.value = loadOwnText();
	} else {
		textBox.value = "";
		message.textContent = "Loading…";
		try {
			const text = await loadPaper(source);
			if (id !== loadId) {
				return;
			}
			textBox.value = text;
			message.textContent = "";
		} catch {
			if (id !== loadId) {
				return;
			}
			message.textContent = "Couldn't load that paper. Check your connection and choose it again.";
		}
	}
	textBox.scrollTop = 0;
	renderPreview();
}

async function fillLibrary(): Promise<void> {
	const group = el("vr-papers");
	try {
		for (const paper of await loadIndex()) {
			const option = document.createElement("option");
			option.value = String(paper.number);
			option.textContent = paperLabel(paper);
			group.append(option);
		}
	} catch {
		message.textContent = "Couldn't load the list of Federalist Papers. You can still paste your own text.";
		return;
	}
	// The saved choice can only be selected once its option exists.
	sourceSelect.value = settings.source;
}

function startReading(): void {
	applySettings(readForm());
	if (textBox.value.trim() === "") {
		message.textContent = message.textContent || "Paste some text or choose a paper first.";
		textBox.focus();
		return;
	}
	window.location.assign(EXERCISE_URL);
}

// ---------- Wiring ----------

function wire(): void {
	form.addEventListener("input", (event) => {
		if (event.target !== sourceSelect && event.target !== textBox) {
			applySettings(readForm());
		}
	});
	form.addEventListener("change", () => writeForm(settings));
	form.addEventListener("submit", (event) => {
		event.preventDefault();
		startReading();
	});

	sourceSelect.addEventListener("change", () => void chooseSource(sourceSelect.value));
	textBox.addEventListener("input", () => {
		// Pasting or editing makes it the user's own text, and cancels any paper still loading.
		loadId++;
		message.textContent = "";
		settings = { ...settings, source: OWN_TEXT };
		sourceSelect.value = OWN_TEXT;
		saveSettings(settings);
		saveOwnText(textBox.value);
		renderPreview();
	});

	el("vb-reset").addEventListener("click", () => {
		const defaults = { ...DEFAULT_SETTINGS, source: settings.source };
		writeForm(defaults);
		applySettings(defaults);
	});
}

writeForm(settings);
applySettings(settings);
new SessionHistory(HISTORY_ACTIVITY, HISTORY_COLUMNS);
wire();
// Shown again from Back or Forward. Reloading, rather than refreshing the form in place, matters: Firefox
// empties autocomplete="off" fields as it restores a page, and the page could also save stale settings.
onShownAgain(() => window.location.reload());
void fillLibrary();
void chooseSource(settings.source);
