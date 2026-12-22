// Moves the reading window around the screen. It travels in a straight line for a while, then turns smoothly onto a
// new random heading, so the eyes keep following it without being able to predict where it goes next. It never leaves
// the area it's given.

// How fast it can turn, in radians a second: quick enough to look deliberate, slow enough to follow.
const TURN_RATE = 2;
// How long it holds a heading before choosing another, in milliseconds.
const HOLD_MIN = 1500;
const HOLD_MAX = 4500;
// Seconds of travel from an edge at which it turns away, so it curves off rather than bumping to a stop.
const EDGE_LOOKAHEAD = 1;

interface IRange {
	max: number;
	min: number;
}

function randomBetween(min: number, max: number): number {
	return min + Math.random() * (max - min);
}

// The signed smallest turn from one heading to another.
function angleBetween(from: number, to: number): number {
	return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export class Drift {
	private readonly area: () => DOMRect;
	private readonly element: HTMLElement;
	private frame = 0;
	private heading = randomBetween(-Math.PI, Math.PI);
	private lastTime = 0;
	private nextTurnAt = 0;
	// Pixels a second.
	private readonly speed: number;
	private target = this.heading;
	private x = 0;
	private y = 0;

	// area gives the part of the screen the element must stay inside; speed is in pixels a second.
	public constructor(element: HTMLElement, speed: number, area: () => DOMRect) {
		this.speed = speed;
		this.element = element;
		this.area = area;
	}

	public start(): void {
		if (this.frame !== 0) {
			return;
		}
		this.lastTime = performance.now();
		this.nextTurnAt = this.lastTime + randomBetween(HOLD_MIN, HOLD_MAX);
		const tick = (time: number) => {
			this.step(Math.min((time - this.lastTime) / 1000, 0.1), time);
			this.lastTime = time;
			this.frame = requestAnimationFrame(tick);
		};
		this.frame = requestAnimationFrame(tick);
	}

	public stop(): void {
		cancelAnimationFrame(this.frame);
		this.frame = 0;
	}

	// Where the offset may go on each axis, so the element stays inside the area.
	private ranges(): { x: IRange; y: IRange } {
		const area = this.area();
		const box = this.element.getBoundingClientRect();
		// Where it would sit with no offset.
		const left = box.left - this.x;
		const top = box.top - this.y;
		const fit = (start: number, size: number, areaStart: number, areaSize: number): IRange => {
			const min = areaStart - start;
			const max = areaStart + areaSize - (start + size);
			// Too big to move on this axis: hold it in the middle.
			return min <= max ? { max, min } : { max: (min + max) / 2, min: (min + max) / 2 };
		};
		return {
			x: fit(left, box.width, area.left, area.width),
			y: fit(top, box.height, area.top, area.height),
		};
	}

	private step(seconds: number, time: number): void {
		const range = this.ranges();
		const near = this.speed * EDGE_LOOKAHEAD;
		const dx = Math.cos(this.heading);
		const dy = Math.sin(this.heading);
		const pushX = this.x - range.x.min < near && dx < 0 ? 1 : range.x.max - this.x < near && dx > 0 ? -1 : 0;
		const pushY = this.y - range.y.min < near && dy < 0 ? 1 : range.y.max - this.y < near && dy > 0 ? -1 : 0;

		if (pushX !== 0 || pushY !== 0) {
			// Heading for an edge: pick a new way that leads away from it, within 60° either side of straight away.
			const away = Math.atan2(pushY, pushX);
			if (Math.abs(angleBetween(away, this.target)) > Math.PI / 3) {
				this.target = away + randomBetween(-Math.PI / 3, Math.PI / 3);
				this.nextTurnAt = time + randomBetween(HOLD_MIN, HOLD_MAX);
			}
		} else if (time >= this.nextTurnAt) {
			this.target = randomBetween(-Math.PI, Math.PI);
			this.nextTurnAt = time + randomBetween(HOLD_MIN, HOLD_MAX);
		}

		const turn = angleBetween(this.heading, this.target);
		this.heading += Math.sign(turn) * Math.min(Math.abs(turn), TURN_RATE * seconds);

		const clamp = (value: number, { max, min }: IRange) => Math.min(max, Math.max(min, value));
		this.x = clamp(this.x + Math.cos(this.heading) * this.speed * seconds, range.x);
		this.y = clamp(this.y + Math.sin(this.heading) * this.speed * seconds, range.y);
		this.element.style.transform = `translate(${this.x}px, ${this.y}px)`;
	}
}
