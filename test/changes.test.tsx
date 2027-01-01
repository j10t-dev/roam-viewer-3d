// What a new version looks like with the old one laid over it, counted in the pixels drawn. In a page, for its WebGL.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import * as Effect from "effect/Effect";
import { Group, Mesh } from "three";
import { type Part, partOf, readPart } from "../part.ts";
import { openViewport } from "../viewport.ts";
import { cuboidStl } from "./followed-part.fixtures.ts";

type Cuboid = { readonly size: readonly [number, number, number]; readonly at?: readonly [number, number, number] };
/** How many pixels show each: what was added, what was taken away (also at the top border), and what is as it was. */
type Seen = { readonly added: number; readonly taken: number; readonly same: number; readonly takenOnBorder: number };

/** Where two surfaces meet, a pixel or so can go either way. */
const A_FEW_ON_EDGES = 20;

describe("an old version laid over the new one", () => {
	let canvas: HTMLCanvasElement;
	beforeEach(async () => {
		await componentPage();
		canvas = document.createElement("canvas");
		canvas.style.cssText = "position: fixed; inset: 0; width: 600px; height: 500px";
		document.body.append(canvas);
	});

	const part = async (...cuboids: readonly Cuboid[]): Promise<Part> => {
		const parts = await Promise.all(
			cuboids.map(async ({ size, at = [0, 0, 0] }) => {
				const { model } = await Effect.runPromise(readPart("stl", cuboidStl(...size)));
				if (model instanceof Mesh) model.geometry.translate(...at);
				return model;
			}),
		);
		return partOf(new Group().add(...parts));
	};

	/** Draws `now` with `old` over it, and counts. */
	const look = (now: Part, old: Part, { reset = false } = {}): Seen => {
		const viewport = openViewport(canvas, () => {});
		// As the pane does: the part comes first, which frames it, and the old one once it is switched on.
		viewport.show(now);
		viewport.show(now, old);
		if (reset) viewport.resetView();
		const copy = document.createElement("canvas");
		copy.width = canvas.width;
		copy.height = canvas.height;
		const brush = copy.getContext("2d")!;
		// At once: the browser empties the canvas after this task.
		brush.drawImage(canvas, 0, 0);
		viewport.dispose();
		const { data } = brush.getImageData(0, 0, copy.width, copy.height);
		const seen = { added: 0, taken: 0, same: 0, takenOnBorder: 0 };
		for (let at = 0; at < data.length; at += 4) {
			const [red, green, blue, alpha] = data.slice(at, at + 4) as unknown as [number, number, number, number];
			const isSolid = alpha > 250;
			// The see-through old part over nothing is more solid than the grid, and than the outline of what is drawn.
			if (alpha < 140) continue;
			if (isSolid && green > red + 25 && green > blue + 15) seen.added++;
			else if (red > green + 25 && red > blue + 25) {
				seen.taken++;
				if (at < copy.width * 4) seen.takenOnBorder++;
			} else if (isSolid) seen.same++;
		}
		return seen;
	};

	it("GIVEN a part that grew taller WHEN the old one is laid over it THEN its new top is added, its foot is as it was, and nothing is taken away", async () => {
		const seen = look(await part({ size: [30, 20, 15] }), await part({ size: [30, 20, 10] }));

		assert.ok(seen.added > 5000 && seen.same > 5000, JSON.stringify(seen));
		assert.ok(seen.taken < A_FEW_ON_EDGES, JSON.stringify(seen));
	});

	it("GIVEN a part that got lower WHEN the old one is laid over it THEN what it lost is there as taken away, and nothing is added", async () => {
		const seen = look(await part({ size: [30, 20, 10] }), await part({ size: [30, 20, 15] }));

		assert.ok(seen.taken > 5000 && seen.same > 5000, JSON.stringify(seen));
		assert.ok(seen.added < A_FEW_ON_EDGES, JSON.stringify(seen));
	});

	it("GIVEN the same part twice WHEN one is laid over the other THEN neither added nor taken away shows anywhere", async () => {
		const seen = look(await part({ size: [30, 20, 10] }), await part({ size: [30, 20, 10] }));

		assert.ok(seen.same > 5000);
		assert.deepEqual([seen.added, seen.taken], [0, 0], JSON.stringify(seen));
	});

	it("GIVEN an eye inside a block that was taken away WHEN the old part is laid over THEN what is left isn't called added", async () => {
		const seen = look(await part({ size: [30, 20, 10] }), await part({ size: [200, 200, 100], at: [-85, -90, 0] }));

		assert.ok(seen.same > 5000, JSON.stringify(seen));
		assert.ok(seen.added < A_FEW_ON_EDGES, JSON.stringify(seen));
	});

	it("GIVEN a tall block that was taken away WHEN the view is reset THEN all of it is in the picture", async () => {
		const seen = look(await part({ size: [30, 20, 10] }), await part({ size: [10, 10, 90] }), { reset: true });

		assert.ok(seen.taken > 2000, JSON.stringify(seen));
		assert.equal(seen.takenOnBorder, 0);
	});

	it("GIVEN a block added behind one that was taken away WHEN the old part is laid over THEN both show", async () => {
		const plate: Cuboid = { size: [30, 30, 3] };
		const now = await part(plate, { size: [30, 3, 15], at: [0, 20, 3] });
		const old = await part(plate, { size: [30, 3, 6], at: [0, 2, 3] });

		const seen = look(now, old);

		assert.ok(seen.added > 3000 && seen.taken > 2000 && seen.same > 2000, JSON.stringify(seen));
	});
});
