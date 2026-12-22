// Where the reader was in each text, and how many lines a session moved through.
//
// A place is kept as a character offset into the text rather than a scroll distance, so it still finds the same line
// after the font, size or window width changes how the text wraps.

import { loadStoredObject, saveStored } from "../vision-common/storage";

const POSITIONS_KEY = "visionreader.positions.v1";

interface IPlace {
	// Which line of the window that character was on.
	row: number;
	offset: number;
	// The text it belongs to, so edited own text starts over rather than landing somewhere arbitrary.
	textHash: string;
}

// Enough to tell one text from another.
function hashText(text: string): string {
	let hash = text.length;
	for (let i = 0; i < text.length; i++) {
		hash = (hash * 31 + text.charCodeAt(i)) % 2147483647;
	}
	return hash.toString(16);
}

function isPlace(value: unknown): value is IPlace {
	const place = value as IPlace | null;
	return typeof place?.offset === "number" && typeof place.row === "number" && typeof place.textHash === "string";
}

// The text node and offset under a point, in whichever form the browser offers.
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
	if (typeof document.caretPositionFromPoint === "function") {
		const position = document.caretPositionFromPoint(x, y);
		return position ? { node: position.offsetNode, offset: position.offset } : null;
	}
	const range = document.caretRangeFromPoint?.(x, y);
	return range ? { node: range.startContainer, offset: range.startOffset } : null;
}

export class ReadingPosition {
	private readonly article: HTMLElement;
	// The lowest the top of the window has reached; the whole text once the end is in view.
	private furthestLine = 0;
	private readonly hash: string;
	// In pixels: the font size times the line spacing, as the reading styles set it.
	private readonly lineHeight: number;
	private readonly lines: number;
	private read = 0;
	private readonly scroller: HTMLElement;
	private readonly source: string;
	private startLine = 0;

	public constructor(scroller: HTMLElement, article: HTMLElement, source: string, text: string, lines: number, lineHeight: number) {
		this.lineHeight = lineHeight;
		this.scroller = scroller;
		this.article = article;
		this.source = source;
		this.lines = lines;
		this.hash = hashText(text);
	}

	// Lines of text that have scrolled through the window, leaving out the blank lines between paragraphs. Counted as
	// the text scrolls, so it's ready however the session ends.
	public linesRead(): number {
		return this.read;
	}

	// Goes back to the saved place, and starts counting lines from there.
	public restore(): void {
		const saved = loadStoredObject(POSITIONS_KEY)[this.source];
		let top = 0;
		if (isPlace(saved) && saved.textHash === this.hash) {
			const line = this.lineOfOffset(saved.offset);
			if (line !== null) {
				top = Math.max(0, line - saved.row);
			}
		}
		this.scroller.scrollTop = top * this.lineHeight;
		this.startLine = this.topLine();
		this.furthestLine = this.startLine;
	}

	// Call as the text scrolls, while it's on screen.
	public update(): void {
		this.furthestLine = Math.max(this.furthestLine, this.isAtEnd() ? this.totalLines() : this.topLine());
		const textLines = this.textLinesBefore();
		const at = (line: number) => textLines[Math.min(line, textLines.length - 1)] ?? 0;
		this.read = Math.max(0, at(this.furthestLine) - at(this.startLine));
		const place = this.placeInWindow();
		if (place) {
			const positions = loadStoredObject(POSITIONS_KEY);
			positions[this.source] = place;
			saveStored(POSITIONS_KEY, JSON.stringify(positions));
		}
	}

	private isAtEnd(): boolean {
		return this.scroller.scrollTop + this.scroller.clientHeight >= this.scroller.scrollHeight - 1;
	}

	// The line of the article a character sits on.
	private lineOfOffset(offset: number): number | null {
		const walker = document.createTreeWalker(this.article, NodeFilter.SHOW_TEXT);
		let remaining = offset;
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			const length = node.textContent?.length ?? 0;
			if (remaining < length) {
				const range = document.createRange();
				range.setStart(node, remaining);
				range.setEnd(node, remaining + 1);
				const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
				const fromTop = rect.top + rect.height / 2 - this.article.getBoundingClientRect().top;
				return Math.floor(fromTop / this.lineHeight);
			}
			remaining -= length;
		}
		return null;
	}

	// The first character on the first line of the window that has text, and which line of the window that is.
	private placeInWindow(): IPlace | null {
		const box = this.scroller.getBoundingClientRect();
		const left = this.article.getBoundingClientRect().left;
		const x = left + Number.parseFloat(getComputedStyle(this.article).paddingLeft) + 1;
		const { lineHeight } = this;
		for (let row = 0; row < this.lines; row++) {
			const y = box.top + (row + 0.5) * lineHeight;
			const caret = y < box.bottom ? caretAt(x, y) : null;
			if (caret && this.article.contains(caret.node)) {
				const offset = this.textOffset(caret.node, caret.offset);
				// A blank line between paragraphs gives the end of the paragraph above.
				if (offset !== null && this.lineOfOffset(offset) === this.topLine() + row) {
					return { offset, row, textHash: this.hash };
				}
			}
		}
		return null;
	}

	// For each line, how many lines above it have text.
	private textLinesBefore(): number[] {
		const { lineHeight } = this;
		const total = this.totalLines();
		const hasText = new Array<boolean>(Math.max(0, total)).fill(false);
		const articleTop = this.article.getBoundingClientRect().top;
		for (const paragraph of this.article.children) {
			const rect = paragraph.getBoundingClientRect();
			const first = Math.round((rect.top - articleTop) / lineHeight);
			const last = Math.round((rect.bottom - articleTop) / lineHeight);
			for (let line = Math.max(0, first); line < Math.min(total, last); line++) {
				hasText[line] = true;
			}
		}
		const before = [0];
		hasText.forEach((text, line) => before.push(before[line] + (text ? 1 : 0)));
		return before;
	}

	private textOffset(target: Node, offset: number): number | null {
		const walker = document.createTreeWalker(this.article, NodeFilter.SHOW_TEXT);
		let total = 0;
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			if (node === target) {
				return total + offset;
			}
			total += node.textContent?.length ?? 0;
		}
		return null;
	}

	private topLine(): number {
		return Math.round(this.scroller.scrollTop / this.lineHeight);
	}

	private totalLines(): number {
		return Math.round(this.article.scrollHeight / this.lineHeight);
	}
}
