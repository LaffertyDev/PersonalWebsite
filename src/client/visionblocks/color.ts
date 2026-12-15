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
