// Which presses on a canvas are taps. In a page, for its pointer events, in the order a browser sends them.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { followTaps } from "../part-taps.ts";

type Press = readonly [kind: string, x: number, more?: PointerEventInit];
const FINGER: PointerEventInit = { pointerId: 1, pointerType: "touch" };
const SECOND: PointerEventInit = { pointerId: 2, pointerType: "touch" };
const MOUSE: PointerEventInit = { pointerId: 3, pointerType: "mouse" };

describe("followTaps", () => {
	/** How many taps `presses` were told as after each of them. */
	const tapsAfter = async (presses: readonly Press[]): Promise<number[]> => {
		await componentPage();
		const canvas = document.createElement("canvas");
		let taps = 0;
		const stop = followTaps(canvas, () => taps++);
		const after = presses.map(([kind, clientX, more]) => {
			canvas.dispatchEvent(new PointerEvent(kind, { clientX, clientY: 50, button: 0, ...more }));
			return taps;
		});
		stop();
		return after;
	};

	const cases: [string, readonly Press[], number[]][] = [
		// Told at the click: before it, a browser still moves the focus to what the finger touched.
		[
			"a finger that rolls a little",
			[
				["pointerdown", 50, FINGER],
				["pointerup", 57, FINGER],
				["click", 57, FINGER],
			],
			[0, 0, 1],
		],
		[
			"a mouse click",
			[
				["pointerdown", 50, MOUSE],
				["pointerup", 50, MOUSE],
				["click", 50, MOUSE],
			],
			[0, 0, 1],
		],
		[
			"a mouse drag",
			[
				["pointerdown", 50, MOUSE],
				["pointerup", 70, MOUSE],
				["click", 70, MOUSE],
			],
			[0, 0, 0],
		],
		[
			"a mouse drag that comes back to where it began",
			[
				["pointerdown", 50, MOUSE],
				["pointermove", 300, MOUSE],
				["pointermove", 51, MOUSE],
				["pointerup", 51, MOUSE],
				["click", 51, MOUSE],
			],
			[0, 0, 0, 0, 0],
		],
		[
			"a pinch",
			[
				["pointerdown", 50, FINGER],
				["pointerdown", 90, SECOND],
				["pointerup", 90, SECOND],
				["pointerup", 50, FINGER],
				["click", 50, FINGER],
			],
			[0, 0, 0, 0, 0],
		],
		[
			"a press the browser takes over",
			[
				["pointerdown", 50, FINGER],
				["pointercancel", 50, FINGER],
				["click", 50, FINGER],
			],
			[0, 0, 0],
		],
	];
	for (const [what, presses, taps] of cases) {
		it(`GIVEN ${what} WHEN it ends THEN it was told as ${taps.at(-1)} taps, at the click`, async () => {
			assert.deepEqual(await tapsAfter(presses), taps);
		});
	}
});
