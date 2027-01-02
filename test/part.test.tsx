// Each format as a real program wrote it (build123d): an L-shaped bracket 30 mm wide (X), 20 deep (Y) and 10 high (Z),
// so that a wrong axis or unit shows. In a page, because a 3MF is read with the page's XML and a STEP file in a worker.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as Effect from "effect/Effect";
import { strFromU8, strToU8, unzipSync, zipSync } from "three/addons/libs/fflate.module.js";
import { checkPart, NOT_LOOKED } from "../followed-part.ts";
import { readPart } from "../part.ts";
import type { PartFormat } from "../part-format.ts";
import { cuboidStl, MemoryFile } from "./followed-part.fixtures.ts";
import { partPage } from "./part-page.ts";
import { partBytes } from "./parts.node.ts";

const bytesOf = async (name: string): Promise<ArrayBuffer> =>
	Uint8Array.from(atob(await partBytes(name)), (c) => c.charCodeAt(0)).buffer;

describe("readPart", () => {
	const files: [string, PartFormat][] = [
		["bracket.stl", "stl"],
		["bracket.3mf", "3mf"],
		["bracket.step", "step"],
	];
	for (const [name, format] of files) {
		it(`GIVEN ${name} WHEN it is read THEN the bracket stands upright at its real size`, async () => {
			await partPage();

			const { width, depth, height } = await Effect.runPromise(readPart(format, await bytesOf(name)));

			assert.deepEqual([width, depth, height].map(Math.round), [30, 20, 10]);
		});

		it(`GIVEN the first half of ${name} WHEN it is read THEN it is refused`, async () => {
			await partPage();
			const whole = await bytesOf(name);

			const refused = await Effect.runPromise(Effect.flip(readPart(format, whole.slice(0, whole.byteLength / 2))));

			assert.equal(refused._tag, "PartUnreadable");
		});
	}

	const names = async (format: PartFormat, bytes: ArrayBuffer): Promise<string[]> =>
		(await Effect.runPromise(readPart(format, bytes))).bodies.map(({ name }) => name);

	const named: [string, PartFormat, string[]][] = [
		["two-bodies.3mf", "3mf", ["body0", "body1"]],
		["two-bodies.step", "step", ["body0", "body1"]],
		// What programs write where nobody gave a name is none.
		["some-coloured.step", "step", ["", "", ""]],
		["bracket.stl", "stl", [""]],
	];
	for (const [name, format, expected] of named) {
		it(`GIVEN ${name} WHEN it is read THEN its bodies have the names the file gives them`, async () => {
			await partPage();

			assert.deepEqual(await names(format, await bytesOf(name)), expected);
		});
	}

	it("GIVEN a plate saved by PrusaSlicer, one of its parts on it twice WHEN it is read THEN each has the name it has there", async () => {
		await partPage();
		const files = unzipSync(new Uint8Array(await bytesOf("two-bodies.3mf")));
		// It names nothing in the model, only in a file of its own.
		files["3D/3dmodel.model"] = strToU8(
			strFromU8(files["3D/3dmodel.model"]!)
				.replace(/ name="body\d"/g, "")
				// A copy is an object of its own, which only the model says is one of another.
				.replace(
					"</resources>",
					'<object id="9" type="model"><components><component objectid="1"/></components></object></resources>',
				)
				.replace(/<item objectid="3"[^>]*>/, '<item objectid="3"/><item objectid="9"/>'),
		);
		files["Metadata/Slic3r_PE_model.config"] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
			<config>
				<object id="3" instances_count="1">
					<metadata type="object" key="name" value="Lid &amp; clip - W61.stl"/>
					<volume firstid="0" lastid="11"><metadata type="volume" key="name" value="Lid.stl"/></volume>
				</object>
				<object id="1" instances_count="2">
					<metadata type="object" key="name" value="Hopper with strip - W60.stl"/>
				</object>
			</config>`);

		assert.deepEqual(await names("3mf", zipSync(files).slice().buffer), [
			"Hopper with strip - W60.stl",
			"Lid & clip - W61.stl",
			"Hopper with strip - W60.stl",
		]);
	});

	it("GIVEN a 3MF that counts in inches WHEN it is read THEN its size is in millimetres", async () => {
		await partPage();
		const files = unzipSync(new Uint8Array(await bytesOf("bracket.3mf")));
		const inInches = strFromU8(files["3D/3dmodel.model"]!).replace('unit="millimeter"', "unit='inch'");
		// Another name for the model than most programs give it, which the file's own list of contents says.
		files["3D/part.model"] = strToU8(inInches);
		delete files["3D/3dmodel.model"];
		files["_rels/.rels"] = strToU8(strFromU8(files["_rels/.rels"]!).replace("3dmodel.model", "part.model"));

		const { width, depth, height } = await Effect.runPromise(readPart("3mf", zipSync(files).slice().buffer));

		assert.deepEqual([width, depth, height].map(Math.round), [762, 508, 254]);
	});

	it("GIVEN an STL with one absurd number in it WHEN it is read THEN it is refused", async () => {
		await partPage();
		const bytes = cuboidStl(30, 20, 10);
		new DataView(bytes).setFloat32(84 + 12, 1e30, true);

		const refused = await Effect.runPromise(Effect.flip(readPart("stl", bytes)));

		assert.equal(refused._tag, "PartUnreadable");
	});

	it("GIVEN a STEP reader that did not load WHEN it loads at the next check THEN the part shows after all", async () => {
		await partPage();
		const bytes = await bytesOf("bracket.step");
		const file = Effect.provide(new MemoryFile(bytes, 1000).layer);
		const RealWorker = globalThis.Worker;
		globalThis.Worker = class extends RealWorker {
			constructor() {
				super("/x/j10t.viewer-3d/no-such-file.js");
			}
		};

		const failed = await Effect.runPromise(checkPart("step", NOT_LOOKED).pipe(file));
		globalThis.Worker = RealWorker;
		const loaded = await Effect.runPromise(checkPart("step", failed).pipe(file));

		assert.deepEqual([failed.state._tag, loaded.state._tag], ["Unavailable", "Following"]);
	});

	it("GIVEN a text STL cut off between two triangles WHEN it is read THEN it is refused", async () => {
		await partPage();
		const triangle = "facet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\n";
		const text = (end: string): ArrayBuffer => new TextEncoder().encode(`solid part\n${triangle}${end}`).buffer;

		const refused = await Effect.runPromise(Effect.flip(readPart("stl", text(""))));
		const whole = await Effect.runPromise(readPart("stl", text("endsolid part\n")));

		assert.equal(refused._tag, "PartUnreadable");
		assert.equal(whole.width, 1);
	});
});
