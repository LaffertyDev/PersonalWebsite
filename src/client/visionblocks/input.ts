// Vision Blocks' actions and how the keyboard and gamepads map to them.

import { pressedButtons, STICK_DEADZONE } from "../vision-common/input";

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

// Standard-mapping gamepads (Xbox / PlayStation / Switch Pro in most browsers).
const PAD_BUTTONS: ReadonlyArray<readonly [number, Action]> = [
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
export function readPad(pad: Gamepad): Set<Action> {
	const now = pressedButtons(pad, PAD_BUTTONS);
	const [stickX = 0, stickY = 0] = pad.axes;
	if (stickX < -STICK_DEADZONE) {
		now.add("left");
	} else if (stickX > STICK_DEADZONE) {
		now.add("right");
	}
	if (stickY > STICK_DEADZONE) {
		now.add("softDrop");
	}
	return now;
}
