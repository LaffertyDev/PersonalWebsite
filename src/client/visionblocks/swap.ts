// A normally distributed value centred between min and max. The range spans three standard deviations either side,
// so only about 1 draw in 370 lands outside it, and those are redrawn rather than piled up at the ends.
export function randomBetween(min: number, max: number, random: () => number = Math.random): number {
	if (max <= min) {
		return min;
	}

	const deviation = (max - min) / 6;
	for (;;) {
		// Box-Muller transform. 1 - random() avoids log(0).
		const normal = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
		const value = (min + max) / 2 + normal * deviation;
		if (value >= min && value <= max) {
			return value;
		}
	}
}

// Decides when colours A and B trade places, waiting a new random time before each swap.
// Driven by play time, so it freezes while the game is paused.
export class SwapSchedule {
	public isSwapped = false;
	private readonly maxSeconds: number;
	private readonly minSeconds: number;
	private nextSwapMs: number;

	public constructor(minSeconds: number, maxSeconds: number) {
		this.minSeconds = minSeconds;
		this.maxSeconds = maxSeconds;
		this.nextSwapMs = this.pickDelayMs();
	}

	public update(playedMs: number): void {
		while (playedMs >= this.nextSwapMs) {
			this.isSwapped = !this.isSwapped;
			this.nextSwapMs += this.pickDelayMs();
		}
	}

	private pickDelayMs(): number {
		return randomBetween(this.minSeconds, this.maxSeconds) * 1000;
	}
}
