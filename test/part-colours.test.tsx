// The colours a part is drawn in, counted in the pixels. The parts were written by build123d: two blocks side by side,
// red and blue or without colour, one red block with a blue top face, and three blocks of which one is red, one has
// only a blue top face and one has no colour.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import * as Effect from "effect/Effect";
import { strFromU8, strToU8, unzipSync, zipSync } from "three/addons/libs/fflate.module.js";
import { type Part, readPart } from "../part.ts";
import { meshesOf } from "../part-colours.ts";
import type { PartFormat } from "../part-format.ts";
import { openViewport } from "../viewport.ts";
import { partBytes } from "./parts.node.ts";

/** How many pixels are plainly red, orange as an uncoloured part is, or blue, and the usual hue in each half. */
type Seen = {
	readonly red: number;
	readonly orange: number;
	readonly blue: number;
	readonly left: number;
	readonly right: number;
};

/** Where two colours meet, a pixel or so can come out as one between them. */
const A_FEW_ON_EDGES = 20;

describe("the colours of a part", () => {
	let canvas: HTMLCanvasElement;
	beforeEach(async () => {
		await componentPage();
		canvas = document.createElement("canvas");
		canvas.style.cssText = "position: fixed; inset: 0; width: 600px; height: 500px";
		document.body.append(canvas);
	});

	const bytesOf = async (name: string): Promise<Uint8Array<ArrayBuffer>> =>
		Uint8Array.from(atob(await partBytes(name)), (c) => c.charCodeAt(0));
	const read = async (name: string): Promise<Part> => {
		const format = name.split(".").at(-1) as PartFormat;
		return Effect.runPromise(readPart(format, (await bytesOf(name)).buffer));
	};
	/** 3MF `name` with `change` made to its model. */
	const readChanged = async (name: string, change: (model: string) => string): Promise<Part> => {
		const files = unzipSync(await bytesOf(name));
		files["3D/3dmodel.model"] = strToU8(change(strFromU8(files["3D/3dmodel.model"]!)));
		return Effect.runPromise(readPart("3mf", zipSync(files).slice().buffer));
	};

	const look = (now: Part, old?: Part): Seen => {
		const viewport = openViewport(canvas, () => {});
		viewport.show(now, old);
		const copy = document.createElement("canvas");
		copy.width = canvas.width;
		copy.height = canvas.height;
		const brush = copy.getContext("2d")!;
		// At once: the browser empties the canvas after this task.
		brush.drawImage(canvas, 0, 0);
		viewport.dispose();
		const { data } = brush.getImageData(0, 0, copy.width, copy.height);
		const seen = { red: 0, orange: 0, blue: 0 };
		const halves: [number[], number[]] = [[], []];
		for (let at = 0; at < data.length; at += 4) {
			const [red, green, blue, alpha] = data.slice(at, at + 4) as unknown as [number, number, number, number];
			const most = Math.max(red, green, blue);
			const span = most - Math.min(red, green, blue);
			// The grid is grey and see-through, and the outlines are nearly black.
			if (alpha < 250 || most < 60 || span < 30) continue;
			const sixth =
				most === red ? (green - blue) / span : most === green ? 2 + (blue - red) / span : 4 + (red - green) / span;
			const hue = (sixth * 60 + 360) % 360;
			const isStrong = span > most * 0.6;
			if (isStrong && (hue < 12 || hue > 345)) seen.red++;
			else if (isStrong && hue > 18 && hue < 40) seen.orange++;
			else if (isStrong && hue > 200 && hue < 260) seen.blue++;
			halves[(at / 4) % copy.width < copy.width / 2 ? 0 : 1].push(hue);
		}
		const usual = (hues: number[]): number => hues.sort((one, other) => one - other)[hues.length >> 1] ?? -1;
		return { ...seen, left: usual(halves[0]), right: usual(halves[1]) };
	};

	for (const name of ["two-colours.3mf", "two-colours.step"]) {
		it(`GIVEN ${name} with a red and a blue body WHEN it is drawn THEN each has its colour`, async () => {
			const seen = look(await read(name));

			assert.ok(seen.red > 2000 && seen.blue > 2000, JSON.stringify(seen));
			assert.equal(seen.orange, 0, JSON.stringify(seen));
		});
	}

	it("GIVEN a STEP body with a face of another colour WHEN it is drawn THEN the face has its own", async () => {
		const seen = look(await read("painted-face.step"));

		assert.ok(seen.red > 2000 && seen.blue > 2000, JSON.stringify(seen));
		assert.equal(seen.orange, 0, JSON.stringify(seen));
	});

	it("GIVEN a 3MF that colours the corners of its triangles WHEN it is drawn THEN those colours show", async () => {
		const part = await readChanged("two-colours.3mf", (model) =>
			model.replace(
				/<basematerials id="(\d+)">.*?displaycolor="(#\w{6})\w*".*?<\/basematerials>/gs,
				'<m:colorgroup id="$1"><m:color color="$2"/></m:colorgroup>',
			),
		);

		const seen = look(part);

		assert.ok(seen.red > 2000 && seen.blue > 2000, JSON.stringify(seen));
	});

	it("GIVEN one body without a colour placed twice WHEN it is drawn THEN each copy has a colour of its own", async () => {
		const part = await readChanged("two-bodies.3mf", (model) =>
			model.replace(/<item objectid="3"[^>]*>/, '<item objectid="1" transform="1 0 0 0 1 0 0 0 1 15 0 0"/>'),
		);

		const seen = look(part);

		assert.ok(Math.abs(seen.left - seen.right) > 40, JSON.stringify(seen));
	});

	for (const name of ["two-bodies.3mf", "two-bodies.step"]) {
		it(`GIVEN ${name} without colours WHEN it is drawn twice THEN each body has a colour of its own, the same both times`, async () => {
			const seen = look(await read(name));

			assert.ok(Math.abs(seen.left - seen.right) > 40, JSON.stringify(seen));
			assert.deepEqual(look(await read(name)), seen);
		});
	}

	it("GIVEN a STEP file with a red body and two without, one with a blue face WHEN it is drawn THEN all else has its body's colour", async () => {
		const seen = look(await read("some-coloured.step"));

		assert.ok(seen.red > 2000 && seen.blue > 2000, JSON.stringify(seen));
		assert.ok(seen.orange < A_FEW_ON_EDGES, JSON.stringify(seen));
	});

	it("GIVEN a 3MF with a red body and one without a colour WHEN it is drawn THEN the other has a colour of its own", async () => {
		const part = await readChanged("two-colours.3mf", (model) => model.replace(' pid="5" pindex="0"', ""));

		const seen = look(part);

		assert.ok(seen.red > 2000, JSON.stringify(seen));
		assert.deepEqual([seen.orange, seen.blue > 2000], [0, false], JSON.stringify(seen));
	});

	it("GIVEN a 3MF that colours only some triangles of a body WHEN it is read THEN each triangle is there once, and the colour shows", async () => {
		// One body whose object names no colour, and all its triangles but the first red.
		const part = await readChanged("two-colours.3mf", (model) => {
			let place = 0;
			return model
				.replace(/<item objectid="4"[^>]*>/, "")
				.replace(' pid="2" pindex="0"', "")
				.replace(/<triangle /g, () => (place++ === 0 || place > 12 ? "<triangle " : '<triangle pid="2" p1="0" '));
		});

		const triangles = meshesOf(part.model).reduce(
			(sum, { geometry }) => sum + (geometry.index ?? geometry.getAttribute("position")).count / 3,
			0,
		);
		const seen = look(part);

		assert.equal(triangles, 12);
		assert.ok(seen.red > 2000, JSON.stringify(seen));
	});

	it("GIVEN one body without a colour WHEN it is drawn THEN it is the orange it always was", async () => {
		const seen = look(await read("bracket.step"));

		assert.ok(seen.orange > 5000, JSON.stringify(seen));
		assert.deepEqual([seen.red, seen.blue], [0, 0]);
	});

	it("GIVEN a part with colours WHEN what changed is shown THEN none of them shows", async () => {
		const part = await read("two-colours.step");

		const seen = look(part, part);

		assert.deepEqual([seen.red, seen.orange, seen.blue], [0, 0, 0], JSON.stringify(seen));
	});
});
