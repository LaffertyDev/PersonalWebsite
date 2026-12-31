// The Vision Blocks settings page: colours, calibration, board options, an example board and past sessions.

import { CalibrationTarget } from "../vision-common/calibration";
import { IPalette } from "../vision-common/color";
import { createColorPanel } from "../vision-common/colorPanel";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { onShownAgain } from "../vision-common/navigation";
import { GamepadPoller, InputHub } from "../vision-common/input";
import { Action, readPad } from "./input";
import { pieceCells } from "./pieces";
import { BlockColor, BoardCanvas, boardPixelSize, fitCellSize, IBoardContents } from "./renderer";
import { DEFAULT_SETTINGS, EXERCISE_URL, HISTORY_ACTIVITY, HISTORY_COLUMNS, IVisionSettings, loadSettings, saveSettings, sanitizeSettings } from "./settings";

const root = el<HTMLElement>("vb-root");
const form = el<HTMLFormElement>("vb-config-form");
const previewWrap = el<HTMLElement>("vb-preview");
const previewNote = el<HTMLElement>("vb-preview-note");
const preview = new BoardCanvas(el<HTMLCanvasElement>("vb-preview-canvas"));

const NUMBER_FIELDS = ["cellSize", "columns", "rows", "gridWidth", "swapMinSeconds", "swapMaxSeconds"] as const;

let settings: IVisionSettings = loadSettings();
// The colours actually painted: the stored hex values, possibly as Display P3 (see color.ts).
let paint: IPalette = settings;
let calibrating = false;

// Lets a controller start the game without touching the mouse.
const input = new InputHub<Action>((action) => {
	if (!calibrating && (action === "pause" || action === "rotateCw")) {
		start();
	}
});
const gamepads = new GamepadPoller(input, readPad);

const calibrationCanvas = document.createElement("canvas");
const calibrationBoard = new BoardCanvas(calibrationCanvas);
const colorPanel = createColorPanel({
	apply: (colors) => applySettings({ ...settings, ...colors }),
	colors: () => settings,
	defaults: DEFAULT_SETTINGS,
	drawPattern: drawCalibrationPattern,
	form,
	names: {
		colorA: { full: "the first eye's blocks", short: "Color A blocks" },
		colorB: { full: "the other eye's blocks", short: "Color B blocks" },
	},
	onCalibrateClose: () => {
		calibrating = false;
		renderPreview();
	},
	onCalibrateOpen: () => {
		calibrating = true;
	},
	patternNoun: "squares",
	root,
});

function field(name: string): HTMLInputElement | HTMLSelectElement {
	return form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
}

function writeForm(values: IVisionSettings): void {
	for (const name of NUMBER_FIELDS) {
		field(name).value = String(values[name]);
	}
	field("touchControls").value = values.touchControls;
	(field("swapColors") as HTMLInputElement).checked = values.swapColors;
	(field("rememberColors") as HTMLInputElement).checked = values.rememberColors;
	(field("guides") as HTMLInputElement).checked = values.guides;
}

function readForm(): IVisionSettings {
	const raw: Record<string, unknown> = {
		...colorPanel.read(),
		guides: (field("guides") as HTMLInputElement).checked,
		rememberColors: (field("rememberColors") as HTMLInputElement).checked,
		swapColors: (field("swapColors") as HTMLInputElement).checked,
	};
	for (const name of [...NUMBER_FIELDS, "touchControls"]) {
		raw[name] = field(name).value;
	}
	// A half-typed number shouldn't wipe the saved value, so blanks fall back to the current setting.
	for (const name of NUMBER_FIELDS) {
		if (raw[name] === "") {
			raw[name] = settings[name];
		}
	}
	return sanitizeSettings(raw);
}

function applySettings(next: IVisionSettings): void {
	settings = next;
	saveSettings(settings);
	paint = colorPanel.show(settings);
	field("swapMinSeconds").disabled = !settings.swapColors;
	field("swapMaxSeconds").disabled = !settings.swapColors;
	renderPreview();
}

// A checkerboard of the colour being hidden: big, high-contrast edges are the hardest test.
function drawCalibrationPattern(stage: HTMLElement, target: CalibrationTarget): void {
	if (!calibrationCanvas.isConnected) {
		stage.append(calibrationCanvas);
	}

	const count = 6;
	const size = fitCellSize(120, count, count, settings.gridWidth, stage.clientWidth, stage.clientHeight);
	calibrationBoard.setLayout(count, count, size, settings.gridWidth);

	const isChecked = (x: number, y: number) => (x + y) % 2 === 0;
	calibrationBoard.draw(paint, { active: [], activeColor: target, colorAt: (x, y) => isChecked(x, y) ? target : null });
}

// A made-up board so colour choices can be judged before playing.
function sampleBoard(columns: number, rows: number, rememberColors: boolean): IBoardContents {
	const locked = new Map<number, BlockColor>();
	const depth = Math.max(1, Math.min(4, Math.floor(rows / 4)));
	for (let k = 0; k < depth; k++) {
		const y = rows - 1 - k;
		const hole = (k * 3 + 2) % columns;
		for (let x = 0; x < columns; x++) {
			const ragged = k === depth - 1 && x % 3 === 0;
			if (x !== hole && !ragged) {
				// Remembered colours change every couple of squares, like pieces of both colours landing side by side.
				locked.set(y * columns + x, rememberColors && Math.floor((x + k) / 2) % 2 === 0 ? "colorA" : "colorB");
			}
		}
	}

	const originX = Math.floor((columns - 3) / 2);
	const originY = Math.floor(rows / 3);
	return {
		active: pieceCells("T", 0).map(([x, y]) => [x + originX, y + originY] as const),
		activeColor: "colorA",
		colorAt: (x, y) => locked.get(y * columns + x) ?? null,
	};
}

function renderPreview(): void {
	if (calibrating) {
		return;
	}

	const styles = getComputedStyle(previewWrap);
	const availableWidth = previewWrap.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
	const availableHeight = Math.max(240, window.innerHeight * 0.75);
	const size = fitCellSize(settings.cellSize, settings.columns, settings.rows, settings.gridWidth, availableWidth, availableHeight, settings.guides);

	preview.setLayout(settings.columns, settings.rows, size, settings.gridWidth, settings.guides);
	preview.draw(paint, sampleBoard(settings.columns, settings.rows, settings.rememberColors));

	const actual = boardPixelSize(settings.columns, settings.rows, settings.cellSize, settings.gridWidth, settings.guides);
	previewNote.textContent = size < settings.cellSize
		? `Full size is ${actual.width}×${actual.height}px; shrunk here to ${size}px squares to fit.`
		: `${actual.width}×${actual.height}px board.`;
}

function start(): void {
	applySettings(readForm());
	window.location.assign(EXERCISE_URL);
}

function frame(): void {
	gamepads.poll();
	window.requestAnimationFrame(frame);
}

function init(): void {
	writeForm(settings);
	applySettings(settings);
	new SessionHistory(HISTORY_ACTIVITY, HISTORY_COLUMNS);

	form.addEventListener("input", () => applySettings(readForm()));
	form.addEventListener("change", () => writeForm(settings));
	form.addEventListener("submit", (event) => {
		event.preventDefault();
		start();
	});
	el<HTMLButtonElement>("vb-reset").addEventListener("click", () => {
		writeForm(DEFAULT_SETTINGS);
		applySettings({ ...DEFAULT_SETTINGS });
	});

	// Shown again from Back or Forward. Reloading, rather than refreshing the form in place, matters: Firefox
	// empties autocomplete="off" fields as it restores a page, and the page could also save stale settings.
	onShownAgain(() => window.location.reload());
	new ResizeObserver(() => renderPreview()).observe(previewWrap);
	window.requestAnimationFrame(frame);
}

init();
