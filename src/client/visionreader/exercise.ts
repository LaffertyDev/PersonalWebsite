// The reading itself, using the text and settings saved on the settings page.

import { applyColorVariables } from "../vision-common/color";
import { el } from "../vision-common/dom";
import { SessionHistory } from "../vision-common/history";
import { leaveFor, onShownAgain } from "../vision-common/navigation";
import { formatDuration, Stopwatch } from "../vision-common/timer";
import { Drift } from "./drift";
import { loadIndex, loadPaper, paperLabel } from "./library";
import { ReadingPosition } from "./position";
import { applyTextStyle, colorAShare, HISTORY_ACTIVITY, HISTORY_COLUMNS, IReaderSettings, loadOwnText, loadSettings, OWN_TEXT, SETTINGS_URL } from "./settings";
import { renderText } from "./words";

type ReadingState = "loading" | "reading" | "paused" | "finished";

const root = el("vb-root");
const scroller = el("vr-scroll");
const article = el("vr-text");
const timeOut = el("vr-time");
const pauseButton = el<HTMLButtonElement>("vr-pause");
const statusBox = el("vr-status");
const statusText = el("vr-status-text");
const statusDetail = el("vr-status-detail");
const resumeButton = el<HTMLButtonElement>("vr-resume");

const settings: IReaderSettings = loadSettings();
let state: ReadingState = "loading";
let position: ReadingPosition | null = null;
let highlights = 0;
// The highlight still on screen, already counted. Changing or extending it doesn't count again.
let lastHighlight: Range | null = null;
let pointerDown = false;
let settleTimer = 0;

// The window moves anywhere on the play screen below the bar.
const drift = new Drift(scroller, settings.velocity, () => {
	const play = el("vr-read");
	const style = getComputedStyle(play);
	const box = play.getBoundingClientRect();
	const top = el("vr-bar").getBoundingClientRect().bottom + Number.parseFloat(style.rowGap);
	const left = box.left + Number.parseFloat(style.paddingLeft);
	const right = box.right - Number.parseFloat(style.paddingRight);
	const bottom = box.bottom - Number.parseFloat(style.paddingBottom);
	return new DOMRect(left, top, right - left, bottom - top);
});

const stopwatch = new Stopwatch((elapsed) => {
	timeOut.textContent = formatDuration(elapsed);
});
const history = new SessionHistory(HISTORY_ACTIVITY, HISTORY_COLUMNS);

function setState(next: ReadingState): void {
	state = next;
	if (state === "reading") {
		stopwatch.start();
		if (settings.moving) {
			drift.start();
		}
	} else {
		stopwatch.stop();
		drift.stop();
	}

	// Hidden rather than removed, so the place in the text is kept.
	scroller.classList.toggle("vr-concealed", state === "paused" || state === "finished");
	pauseButton.disabled = state !== "reading";
	statusBox.hidden = state === "reading" || state === "loading";
	statusText.textContent = state === "finished" ? "Finished" : "Paused";
	const lines = position?.linesRead() ?? 0;
	statusDetail.textContent = `You read ${lines} ${lines === 1 ? "line" : "lines"} in ${formatDuration(stopwatch.elapsedMs)}`
		+ ` and highlighted ${highlights} ${highlights === 1 ? "time" : "times"}`;
	resumeButton.textContent = state === "finished" ? "Keep reading" : "Resume";

	if (state === "reading") {
		// Lets Space, Page Down and the arrow keys scroll straight away.
		scroller.focus();
	} else if (state !== "loading") {
		resumeButton.focus();
	}
}

function exit(): void {
	history.end();
	leaveFor(SETTINGS_URL);
}

function pauseIfReading(): void {
	if (state === "reading") {
		setState("paused");
	}
}

// The chosen text, and what to call it in the history.
async function loadText(): Promise<{ label: string; text: string }> {
	if (settings.source === OWN_TEXT) {
		return { label: "Own text", text: loadOwnText() };
	}
	const [text, papers] = await Promise.all([loadPaper(settings.source), loadIndex().catch(() => [])]);
	const paper = papers.find((item) => String(item.number) === settings.source);
	return { label: paper ? paperLabel(paper) : `No. ${settings.source}`, text };
}

// The reading styles set the font size in pixels and the spacing as a multiple of it.
function lineHeightPx(): number {
	return settings.fontSize * settings.lineHeight;
}

// Keys move the text by whole lines, so the window keeps showing exactly the chosen number. A page keeps its last
// line in view.
function linesFor(event: KeyboardEvent): number {
	const page = Math.max(1, settings.visibleLines - 1);
	switch (event.code) {
		case "ArrowDown": return 1;
		case "ArrowUp": return -1;
		case "PageDown": return page;
		case "PageUp": return -page;
		case "Space": return event.shiftKey ? -page : page;
		default: return 0;
	}
}

function scrollByLines(lines: number): void {
	const lineHeight = lineHeightPx();
	const line = Math.round(scroller.scrollTop / lineHeight) + lines;
	scroller.scrollTop = Math.max(0, line) * lineHeight;
}

// Counts a highlight once a selection of the text is finished.
function countHighlight(): void {
	const selection = window.getSelection();
	if (!selection || selection.isCollapsed) {
		// Cleared, so highlighting the same words again is a new highlight.
		lastHighlight = null;
		return;
	}
	if (state !== "reading" || selection.toString().trim() === ""
		|| !article.contains(selection.anchorNode) || !article.contains(selection.focusNode)) {
		return;
	}
	const range = selection.getRangeAt(0);
	const overlapsLast = lastHighlight !== null
		&& range.compareBoundaryPoints(Range.START_TO_END, lastHighlight) >= 0
		&& range.compareBoundaryPoints(Range.END_TO_START, lastHighlight) <= 0;
	if (!overlapsLast) {
		highlights++;
	}
	lastHighlight = range.cloneRange();
}

function wire(): void {
	// A mouse or finger selection is finished when it lets go. Keyboard and touch-handle selections have no such moment,
	// so they count once the selection stops changing.
	document.addEventListener("pointerdown", () => {
		pointerDown = true;
	});
	document.addEventListener("pointerup", () => {
		pointerDown = false;
		countHighlight();
	});
	document.addEventListener("pointercancel", () => {
		pointerDown = false;
	});
	document.addEventListener("selectionchange", () => {
		window.clearTimeout(settleTimer);
		if (!pointerDown) {
			settleTimer = window.setTimeout(countHighlight, 500);
		}
	});
	scroller.addEventListener("keydown", (event) => {
		const lines = linesFor(event);
		if (lines !== 0 && state === "reading" && !event.metaKey && !event.ctrlKey && !event.altKey) {
			event.preventDefault();
			scrollByLines(lines);
		}
	});

	pauseButton.addEventListener("click", pauseIfReading);
	resumeButton.addEventListener("click", () => setState("reading"));
	el("vr-finish").addEventListener("click", () => setState("finished"));
	el("vr-configure").addEventListener("click", exit);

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

async function init(): Promise<void> {
	applyColorVariables(root, settings);
	applyTextStyle(root, settings);
	document.documentElement.classList.add("vb-playing");
	wire();
	// Shown again from Back or Forward: start fresh, with any settings changed since.
	onShownAgain(() => window.location.reload());
	setState("loading");
	article.textContent = "Loading…";

	let loaded: { label: string; text: string };
	try {
		loaded = await loadText();
	} catch {
		article.textContent = "Couldn't load that paper. Check your connection and try again.";
		return;
	}
	if (loaded.text.trim() === "") {
		article.textContent = "There's no text to read. Go back and paste some, or choose a paper.";
		return;
	}

	renderText(article, loaded.text, settings.coloredShare, colorAShare(settings), Math.random() * 1e9);
	// The place is found by laying the text out, so the font has to be in first.
	await document.fonts.ready;
	const place = new ReadingPosition(scroller, article, settings.source, loaded.text, settings.visibleLines, lineHeightPx());
	place.restore();
	position = place;
	scroller.addEventListener("scroll", () => {
		if (state === "reading") {
			place.update();
		}
	});
	history.begin(() => ({ durationMs: stopwatch.elapsedMs, stats: { highlights, lines: place.linesRead(), text: loaded.label } }));
	setState("reading");
}

void init();
