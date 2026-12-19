// Every input device (keyboard, gamepad, touch buttons) reports presses and releases of abstract actions here.
// An action counts as held while any source holds it, so e.g. a key and a touch button can overlap safely.

export class InputHub<A extends string> {
	private readonly held = new Map<A, Set<string>>();
	private readonly onPress: (action: A) => void;

	public constructor(onPress: (action: A) => void) {
		this.onPress = onPress;
	}

	public isHeld(action: A): boolean {
		return (this.held.get(action)?.size ?? 0) > 0;
	}

	public press(action: A, source: string): void {
		let sources = this.held.get(action);
		if (!sources) {
			sources = new Set();
			this.held.set(action, sources);
		}

		const wasHeld = sources.size > 0;
		sources.add(source);
		if (!wasHeld) {
			this.onPress(action);
		}
	}

	public release(action: A, source: string): void {
		this.held.get(action)?.delete(source);
	}

	public releaseAll(): void {
		this.held.clear();
	}
}

export const STICK_DEADZONE = 0.5;

// The actions whose buttons are down, for standard-mapping gamepads (Xbox / PlayStation / Switch Pro in most browsers).
export function pressedButtons<A extends string>(pad: Gamepad, buttons: ReadonlyArray<readonly [number, A]>): Set<A> {
	const pressed = new Set<A>();
	for (const [index, action] of buttons) {
		if (pad.buttons[index]?.pressed) {
			pressed.add(action);
		}
	}
	return pressed;
}

// Turns each connected gamepad's state into presses and releases, using `read` to say which actions it holds.
export class GamepadPoller<A extends string> {
	private readonly hub: InputHub<A>;
	private readonly lastHeld = new Map<number, Set<A>>();
	private readonly read: (pad: Gamepad) => Set<A>;

	public constructor(hub: InputHub<A>, read: (pad: Gamepad) => Set<A>) {
		this.hub = hub;
		this.read = read;
	}

	public poll(): void {
		const pads = navigator.getGamepads ? navigator.getGamepads() : [];
		const seen = new Set<number>();

		for (const pad of pads) {
			if (pad?.connected) {
				seen.add(pad.index);
				this.diff(pad.index, this.read(pad));
			}
		}

		for (const index of [...this.lastHeld.keys()]) {
			if (!seen.has(index)) {
				this.diff(index, new Set());
				this.lastHeld.delete(index);
			}
		}
	}

	private diff(index: number, now: Set<A>): void {
		const source = `pad${index}`;
		const before = this.lastHeld.get(index) ?? new Set<A>();
		for (const action of before) {
			if (!now.has(action)) {
				this.hub.release(action, source);
			}
		}
		for (const action of now) {
			if (!before.has(action)) {
				this.hub.press(action, source);
			}
		}
		this.lastHeld.set(index, now);
	}
}

// Wires on-screen buttons carrying data-action to the hub, one source per finger.
export function wireTouchButtons<A extends string>(container: HTMLElement, hub: InputHub<A>): void {
	for (const button of container.querySelectorAll<HTMLButtonElement>("[data-action]")) {
		const action = button.dataset.action as A;
		const release = (event: PointerEvent) => {
			hub.release(action, `touch:${event.pointerId}`);
			button.classList.remove("vb-down");
		};
		button.addEventListener("pointerdown", (event) => {
			event.preventDefault();
			button.setPointerCapture(event.pointerId);
			button.classList.add("vb-down");
			hub.press(action, `touch:${event.pointerId}`);
		});
		button.addEventListener("pointerup", release);
		button.addEventListener("pointercancel", release);
		button.addEventListener("lostpointercapture", release);
		button.addEventListener("contextmenu", (event) => event.preventDefault());
	}
}
