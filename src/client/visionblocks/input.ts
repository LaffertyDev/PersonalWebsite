// Every input device (keyboard, gamepad, touch buttons) reports presses and releases of abstract actions here.
// An action counts as held while any source holds it, so e.g. a key and a touch button can overlap safely.

export type Action = "left" | "right" | "softDrop" | "hardDrop" | "rotateCw" | "rotateCcw" | "pause" | "quit";

export const KEY_BINDINGS: Readonly<Record<string, Action>> = {
	ArrowDown: "softDrop",
	ArrowLeft: "left",
	ArrowRight: "right",
	ArrowUp: "rotateCw",
	Enter: "hardDrop",
	Escape: "quit",
	KeyA: "left",
	KeyD: "right",
	KeyE: "rotateCw",
	KeyP: "pause",
	KeyQ: "rotateCcw",
	KeyS: "softDrop",
	KeyW: "rotateCw",
	KeyX: "rotateCw",
	KeyZ: "rotateCcw",
	ShiftLeft: "hardDrop",
	ShiftRight: "hardDrop",
	Space: "pause",
};

export class InputHub {
	private readonly held = new Map<Action, Set<string>>();
	private readonly onPress: (action: Action) => void;

	public constructor(onPress: (action: Action) => void) {
		this.onPress = onPress;
	}

	public isHeld(action: Action): boolean {
		return (this.held.get(action)?.size ?? 0) > 0;
	}

	public press(action: Action, source: string): void {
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

	public release(action: Action, source: string): void {
		this.held.get(action)?.delete(source);
	}

	public releaseAll(): void {
		this.held.clear();
	}
}

// Standard-mapping gamepads (Xbox / PlayStation / Switch Pro in most browsers).
const PAD_BUTTONS: ReadonlyArray<[number, Action]> = [
	[0, "rotateCw"], // A / Cross
	[1, "rotateCcw"], // B / Circle
	[2, "rotateCcw"], // X / Square
	[3, "rotateCw"], // Y / Triangle
	[4, "rotateCcw"], // left bumper
	[5, "rotateCw"], // right bumper
	[8, "quit"], // back / select / share
	[9, "pause"], // start / options
	[12, "hardDrop"], // d-pad up
	[13, "softDrop"], // d-pad down
	[14, "left"], // d-pad left
	[15, "right"], // d-pad right
];
const STICK_DEADZONE = 0.5;

export class GamepadPoller {
	private readonly hub: InputHub;
	private readonly lastHeld = new Map<number, Set<Action>>();

	public constructor(hub: InputHub) {
		this.hub = hub;
	}

	public poll(): void {
		const pads = navigator.getGamepads ? navigator.getGamepads() : [];
		const seen = new Set<number>();

		for (const pad of pads) {
			if (!pad || !pad.connected) {
				continue;
			}
			seen.add(pad.index);

			const now = new Set<Action>();
			for (const [index, action] of PAD_BUTTONS) {
				if (pad.buttons[index]?.pressed) {
					now.add(action);
				}
			}

			const [stickX = 0, stickY = 0] = pad.axes;
			if (stickX < -STICK_DEADZONE) {
				now.add("left");
			} else if (stickX > STICK_DEADZONE) {
				now.add("right");
			}
			if (stickY > STICK_DEADZONE) {
				now.add("softDrop");
			}

			this.diff(pad.index, now);
		}

		for (const index of [...this.lastHeld.keys()]) {
			if (!seen.has(index)) {
				this.diff(index, new Set());
				this.lastHeld.delete(index);
			}
		}
	}

	private diff(index: number, now: Set<Action>): void {
		const source = `pad${index}`;
		const before = this.lastHeld.get(index) ?? new Set<Action>();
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
