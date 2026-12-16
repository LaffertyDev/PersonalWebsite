// 0:07, 12:34, or 1:02:03 once past an hour.
export function formatDuration(ms: number): string {
	const total = Math.floor(ms / 1000);
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const seconds = String(total % 60).padStart(2, "0");
	return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

const TICK_MS = 250;
// A longer gap means the machine slept, which isn't time spent on the activity.
const MAX_GAP_MS = 5000;

// Counts up only while running, for activities that don't have their own game loop.
export class Stopwatch {
	public elapsedMs = 0;
	private interval = 0;
	private lastTick = 0;
	private readonly onTick: (elapsedMs: number) => void;

	public constructor(onTick: (elapsedMs: number) => void) {
		this.onTick = onTick;
	}

	public reset(): void {
		this.stop();
		this.elapsedMs = 0;
		this.onTick(0);
	}

	public start(): void {
		if (this.interval === 0) {
			this.lastTick = performance.now();
			this.interval = window.setInterval(() => this.tick(), TICK_MS);
		}
	}

	public stop(): void {
		if (this.interval !== 0) {
			this.tick();
			window.clearInterval(this.interval);
			this.interval = 0;
		}
	}

	private tick(): void {
		const now = performance.now();
		const gap = now - this.lastTick;
		this.lastTick = now;
		if (gap <= MAX_GAP_MS) {
			this.elapsedMs += gap;
		}
		this.onTick(this.elapsedMs);
	}
}
