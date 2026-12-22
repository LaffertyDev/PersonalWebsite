// Evens out how bright the words look through each lens. Lenses rarely pass the same amount of light, and a colour
// can't go above full strength, so matching mostly means turning the brighter words down.

import { combinedColor, hueOf, parseHex, toHex } from "../vision-common/color";
import { IReaderSettings } from "./settings";

export function brightnessOf(hex: string): number {
	return Math.round(Math.max(...parseHex(hex)) / 2.55);
}

export function withBrightness(hex: string, percent: number): string {
	return toHex(hueOf(hex, "#ffffff").map((channel) => channel * percent * 2.55));
}

// Keeps normal text matched when A or B changes, unless it has been set to some other colour by hand.
export function followNormalText(before: IReaderSettings, after: IReaderSettings): IReaderSettings {
	const isMatched = before.colorC === combinedColor(before, before.normalLevel);
	return isMatched && after.colorC === before.colorC
		? { ...after, colorC: combinedColor(after, after.normalLevel) }
		: after;
}
