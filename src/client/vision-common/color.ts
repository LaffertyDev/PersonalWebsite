// Colour helpers.
//
// Why "native primaries": on a wide-colour (Display P3) screen, a web page's #ff0000 is the *sRGB* red, which is
// less saturated than the panel's own red. To show it, the screen mixes in a little of its green subpixel (~3%),
// and sRGB #00ff00 mixes in ~18% of the red subpixel. That light passes straight through the "wrong" lens of
// red/green glasses. Drawing the same numbers as Display P3 coordinates instead lights only the intended subpixel.

export type Rgb = [number, number, number];

export function parseHex(hex: string): Rgb {
	return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

export function toHex(channels: readonly number[]): string {
	return "#" + channels.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("");
}

// The colour's hue with its brightest channel at 1, so a brightness slider keeps the hue.
export function hueOf(hex: string, fallback: string): Rgb {
	let rgb = parseHex(hex);
	if (Math.max(...rgb) === 0) {
		rgb = parseHex(fallback);
	}
	const peak = Math.max(...rgb);
	return rgb.map((c) => c / peak) as Rgb;
}

let nativeSupport: boolean | null = null;

// True when the screen is wide-colour and this browser can paint both CSS and canvas in Display P3.
export function nativePrimariesAvailable(): boolean {
	if (nativeSupport === null) {
		let canvasP3: boolean;
		try {
			const ctx = document.createElement("canvas").getContext("2d", { colorSpace: "display-p3" });
			canvasP3 = ctx?.getContextAttributes().colorSpace === "display-p3";
		} catch {
			canvasP3 = false;
		}
		nativeSupport = canvasP3
			&& window.matchMedia("(color-gamut: p3)").matches
			&& CSS.supports("color", "color(display-p3 1 0 0)");
	}
	return nativeSupport;
}

// The CSS colour string to paint a stored hex value with.
export function paintColor(hex: string, native: boolean): string {
	if (!native || !nativePrimariesAvailable()) {
		return hex;
	}
	const [r, g, b] = parseHex(hex).map((c) => +(c / 255).toFixed(4));
	return `color(display-p3 ${r} ${g} ${b})`;
}

// Accepts what people tend to type: "#ff8800", "ff8800", "#f80", "255, 136, 0" or "rgb(255 136 0)".
export function parseColorText(text: string): string | null {
	const value = text.trim().toLowerCase();

	const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value);
	if (hex) {
		const digits = hex[1].length === 3 ? [...hex[1]].map((d) => d + d).join("") : hex[1];
		return `#${digits}`;
	}

	const rgb = /^(?:rgb\s*\(\s*)?(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*\)?$/.exec(value);
	if (rgb) {
		const channels = rgb.slice(1, 4).map((c) => Number.parseInt(c, 10));
		if (channels.every((c) => c <= 255)) {
			return toHex(channels);
		}
	}

	return null;
}

// The four colour roles every red/green activity shares:
//   A = seen by one eye, B = seen by the other, C = seen by both, D = background.
export interface IPalette {
	colorA: string;
	colorB: string;
	colorC: string;
	colorD: string;
}

export interface IColorSettings extends IPalette {
	nativePrimaries: boolean;
}

export const COLOR_FIELDS = ["colorA", "colorB", "colorC", "colorD"] as const;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function validHex(value: unknown, fallback: string): string {
	return typeof value === "string" && HEX_COLOR.test(value) ? value.toLowerCase() : fallback;
}

export function sanitizeColors(raw: Partial<Record<keyof IColorSettings, unknown>>, defaults: IColorSettings): IColorSettings {
	return {
		colorA: validHex(raw.colorA, defaults.colorA),
		colorB: validHex(raw.colorB, defaults.colorB),
		colorC: validHex(raw.colorC, defaults.colorC),
		colorD: validHex(raw.colorD, defaults.colorD),
		nativePrimaries: raw.nativePrimaries === undefined ? defaults.nativePrimaries : raw.nativePrimaries === true,
	};
}

// Sets --vb-a..d on the element for CSS to use, and returns the colours to paint with.
export function applyColorVariables(root: HTMLElement, colors: IColorSettings): IPalette {
	const paint = toPalette(colors);
	root.style.setProperty("--vb-a", paint.colorA);
	root.style.setProperty("--vb-b", paint.colorB);
	root.style.setProperty("--vb-c", paint.colorC);
	root.style.setProperty("--vb-d", paint.colorD);
	return paint;
}

export function toPalette(colors: IColorSettings): IPalette {
	return {
		colorA: paintColor(colors.colorA, colors.nativePrimaries),
		colorB: paintColor(colors.colorB, colors.nativePrimaries),
		colorC: paintColor(colors.colorC, colors.nativePrimaries),
		colorD: paintColor(colors.colorD, colors.nativePrimaries),
	};
}

// Colours A and B together, so each lens shows it in the same colour as that eye's own things.
export function combinedColor(colors: IColorSettings, percent = 100): string {
	const b = parseHex(colors.colorB);
	return toHex(parseHex(colors.colorA).map((channel, i) => Math.max(channel, b[i]) * percent / 100));
}
