// Evens out how bright the words look through each lens. Lenses rarely pass the same amount of light, and a colour
// can't go above full strength, so matching mostly means turning the brighter words down.

import { combinedColor, hueOf, IColorSettings, parseHex, toHex } from "../vision-common/color";
import { IReaderSettings } from "./settings";

export function brightnessOf(hex: string): number {
	return Math.round(Math.max(...parseHex(hex)) / 2.55);
}

export function withBrightness(hex: string, percent: number): string {
	return toHex(hueOf(hex, "#ffffff").map((channel) => channel * percent * 2.55));
}

// The words seen through the green lens, whichever of A and B that is.
export function greenWords(colors: IColorSettings): "colorA" | "colorB" | null {
	const isGreen = (hex: string) => {
		const [r, g, b] = parseHex(hex);
		return g > r && g >= b;
	};
	return isGreen(colors.colorB) ? "colorB" : isGreen(colors.colorA) ? "colorA" : null;
}

// Blue as a percentage of the green channel.
export function blueIn(hex: string): number {
	const [, g, b] = parseHex(hex);
	return g === 0 ? 0 : Math.round(b / g * 100);
}

export function withBlue(hex: string, percent: number): string {
	const [r, g] = parseHex(hex);
	return toHex([r, g, g * percent / 100]);
}

// Keeps normal text matched when A or B changes, unless it has been set to some other colour by hand.
export function followNormalText(before: IReaderSettings, after: IReaderSettings): IReaderSettings {
	const isMatched = before.colorC === combinedColor(before, before.normalLevel);
	return isMatched && after.colorC === before.colorC
		? { ...after, colorC: combinedColor(after, after.normalLevel) }
		: after;
}
