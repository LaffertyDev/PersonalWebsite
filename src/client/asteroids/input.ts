// Vision Asteroids' actions and how the keyboard and gamepads map to them.

import { pressedButtons, STICK_DEADZONE } from "../vision-common/input";

export type Action = "left" | "right" | "thrust" | "brake" | "fire" | "pause" | "quit";

export const KEY_BINDINGS: Readonly<Record<string, Action>> = {
	ArrowDown: "brake",
	ArrowLeft: "left",
	ArrowRight: "right",
	ArrowUp: "thrust",
	Enter: "fire",
	Escape: "quit",
	KeyA: "left",
	KeyD: "right",
	KeyJ: "fire",
	KeyP: "pause",
	KeyS: "brake",
	KeyW: "thrust",
	Space: "fire",
};

const PAD_BUTTONS: ReadonlyArray<readonly [number, Action]> = [
	[0, "fire"], // A / Cross
	[1, "brake"], // B / Circle
	[2, "fire"], // X / Square
	[5, "fire"], // right bumper
	[6, "brake"], // left trigger
	[7, "thrust"], // right trigger
	[8, "quit"], // back / select / share
	[9, "pause"], // start / options
	[12, "thrust"], // d-pad up
	[13, "brake"], // d-pad down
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
	if (stickY < -STICK_DEADZONE) {
		now.add("thrust");
	} else if (stickY > STICK_DEADZONE) {
		now.add("brake");
	}
	return now;
}
