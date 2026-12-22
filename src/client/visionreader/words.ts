// Splits text into words and randomly assigns each to one eye (A or B) or to both (normal).

export type WordEye = "a" | "b" | "both";

export interface ISegment {
	eye: WordEye;
	text: string;
}

// A small repeatable generator, so redrawing the same text keeps every word's colour.
export function seededRandom(seed: number): () => number {
	const modulus = 2147483647;
	let state = (Math.abs(Math.floor(seed)) % (modulus - 1)) + 1;
	return () => {
		state = (state * 48271) % modulus;
		return (state - 1) / (modulus - 1);
	};
}

export function splitParagraphs(text: string): string[] {
	return text.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p !== "");
}

// Joining every segment's text gives back exactly the original paragraph.
// coloredShare is the percentage of words drawn for one eye, and aShare the percentage of those drawn in colour A.
export function assignWords(paragraph: string, coloredShare: number, aShare: number, random: () => number): ISegment[] {
	const segments: ISegment[] = [];
	// Dashes separate words as well as spaces do: "Union--the" is two words.
	for (const text of paragraph.split(/(\s+|-{2,}|—)/)) {
		if (text === "") {
			continue;
		}

		let eye: WordEye = "both";
		if (/[\p{L}\p{N}]/u.test(text)) {
			// Always draw both numbers, so changing the share doesn't reshuffle the words already coloured.
			const isColored = random() * 100 < coloredShare;
			const side = random() * 100 < aShare ? "a" : "b";
			eye = isColored ? side : "both";
		}

		const last = segments.at(-1);
		if (eye === "both" && last?.eye === "both") {
			last.text += text;
		} else {
			segments.push({ eye, text });
		}
	}
	return segments;
}

export function renderText(container: HTMLElement, text: string, coloredShare: number, aShare: number, seed: number): void {
	const random = seededRandom(seed);
	container.replaceChildren(...splitParagraphs(text).map((paragraph) => {
		const p = document.createElement("p");
		for (const { eye, text: words } of assignWords(paragraph, coloredShare, aShare, random)) {
			if (eye === "both") {
				p.append(words);
			} else {
				const span = document.createElement("span");
				span.className = `vr-${eye}`;
				span.textContent = words;
				p.append(span);
			}
		}
		return p;
	}));
}
