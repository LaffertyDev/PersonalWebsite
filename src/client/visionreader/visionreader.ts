import { CalibrationTarget, ICalibrationSlider, ICalibrationStep } from "../vision-common/calibration";
import { combinedColor } from "../vision-common/color";
import { createColorPanel } from "../vision-common/colorPanel";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { formatDuration, Stopwatch } from "../vision-common/timer";
import { brightnessOf, followNormalText, greenWords, blueIn, withBlue, withBrightness } from "./balance";
import { loadIndex, loadPaper } from "./library";
import { DEFAULT_SETTINGS, IReaderSettings, loadOwnText, loadSettings, OWN_TEXT, sanitizeSettings, saveOwnText, saveSettings } from "./settings";
import { renderText } from "./words";

type ReadingState = "idle" | "reading" | "paused" | "finished";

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

const readScreen = el("vr-read");
const scroller = el("vr-scroll");
const article = el("vr-text");
const timeOut = el("vr-time");
const pauseButton = el<HTMLButtonElement>("vr-pause");
const statusBox = el("vr-status");
const statusText = el("vr-status-text");
const statusDetail = el("vr-status-detail");
const resumeButton = el<HTMLButtonElement>("vr-resume");

const NUMBER_FIELDS = ["fontSize", "lineHeight", "coloredShare"] as const;

let settings: IReaderSettings = loadSettings();
let state: ReadingState = "idle";
// Counts text loads, so a slow download can't overwrite a later choice.
let loadId = 0;

const calibrationText = document.createElement("div");
calibrationText.className = "vr-text vr-cal-text";

const stopwatch = new Stopwatch((elapsed) => {
	timeOut.textContent = formatDuration(elapsed);
});

const history = new SessionHistory("visionreader", [{ key: "text", label: "Text" }]);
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
	root.style.setProperty("--vr-size", `${settings.fontSize}px`);
	root.style.setProperty("--vr-line", String(settings.lineHeight));
	root.style.setProperty("--vr-font", settings.font === "sans" ? "Arial, Helvetica, sans-serif" : "Georgia, 'Times New Roman', serif");
	root.style.setProperty("--vr-weight", settings.bold ? "bold" : "normal");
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
			option.textContent = `No. ${paper.number}: ${paper.title} (${paper.author})`;
			group.append(option);
		}
	} catch {
		message.textContent = "Couldn't load the list of Federalist Papers. You can still paste your own text.";
		return;
	}
	// The saved choice can only be selected once its option exists.
	sourceSelect.value = settings.source;
}

// ---------- Reading screen ----------

function setState(next: ReadingState): void {
	state = next;
	// Finishing can be followed by "Keep reading", so the session only ends on leaving the reading screen.
	if (state === "idle") {
		history.end();
	}
	if (state === "reading") {
		stopwatch.start();
	} else {
		stopwatch.stop();
	}

	readScreen.hidden = state === "idle";
	document.documentElement.classList.toggle("vb-playing", state !== "idle");
	// Hidden rather than removed, so the place in the text is kept.
	scroller.classList.toggle("vr-concealed", state !== "reading");
	pauseButton.disabled = state !== "reading";
	statusBox.hidden = state === "reading" || state === "idle";
	statusText.textContent = state === "finished" ? "Finished" : "Paused";
	statusDetail.textContent = `You read for ${formatDuration(stopwatch.elapsedMs)}`;
	resumeButton.textContent = state === "finished" ? "Keep reading" : "Resume";

	if (state === "reading") {
		// Lets Space, Page Down and the arrow keys scroll straight away.
		scroller.focus();
	} else if (state !== "idle") {
		resumeButton.focus();
	}
}

function startReading(): void {
	applySettings(readForm());
	writeForm(settings);

	if (textBox.value.trim() === "") {
		message.textContent = message.textContent || "Paste some text or choose a paper first.";
		textBox.focus();
		return;
	}

	renderText(article, textBox.value, settings.coloredShare, Math.random() * 1e9);
	stopwatch.reset();
	const text = settings.source === OWN_TEXT ? "Own text" : sourceSelect.selectedOptions[0]?.textContent ?? "";
	history.begin(() => ({ durationMs: stopwatch.elapsedMs, stats: { text } }));
	setState("reading");
	scroller.scrollTop = 0;
}

function pauseIfReading(): void {
	if (state === "reading") {
		setState("paused");
	}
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

	pauseButton.addEventListener("click", pauseIfReading);
	resumeButton.addEventListener("click", () => setState("reading"));
	el("vr-finish").addEventListener("click", () => setState("finished"));
	el("vr-configure").addEventListener("click", () => setState("idle"));

	window.addEventListener("keydown", (event) => {
		if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
			return;
		}
		if (event.code === "KeyP" && (state === "reading" || state === "paused")) {
			setState(state === "reading" ? "paused" : "reading");
		} else if (event.code === "Escape" && (state === "reading" || state === "paused")) {
			setState("finished");
		}
	});

	// Time in another tab or with the phone locked isn't reading time.
	document.addEventListener("visibilitychange", () => {
		if (document.hidden) {
			pauseIfReading();
		}
	});
}

writeForm(settings);
applySettings(settings);
wire();
void fillLibrary();
void chooseSource(settings.source);
