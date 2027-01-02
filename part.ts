// A part file's contents as one shape three.js can draw, whatever the format: in millimetres, Z up, as a slicer has it.

import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import {
	Box3,
	BufferGeometry,
	Float32BufferAttribute,
	Group,
	Mesh,
	type Object3D,
	Uint32BufferAttribute,
	Vector3,
} from "three";
import { strFromU8, unzipSync } from "three/addons/libs/fflate.module.js";
import { ThreeMFLoader } from "three/addons/loaders/3MFLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { type Body, bodiesOf } from "./part-bodies.ts";
import {
	bodyColour,
	drawTrianglesOnce,
	type Paint,
	type Paints,
	paints3mf,
	type SolidColours,
	solidPaint,
} from "./part-colours.ts";
import type { PartFormat } from "./part-format.ts";
import { STEP_READER_PATH } from "./step-reader-path.ts";

/** A part as its file describes it, in millimetres with Z up. `box` is the space it takes up in its own file. */
export type Part = {
	readonly model: Object3D;
	/** The colours of the model's meshes. One that is not in it is drawn in the plain colour. */
	readonly paints: Paints;
	/** What the file places side by side, in its order. */
	readonly bodies: readonly Body[];
	readonly box: Box3;
	readonly width: number;
	readonly depth: number;
	readonly height: number;
};

/** A file whose contents are no part: cut short, damaged, or empty. */
export class PartUnreadable extends Schema.TaggedError<PartUnreadable>()("PartUnreadable", { reason: Schema.String }) {}

/** The STEP reader could not be loaded, which says nothing about the file. */
export class StepReaderMissing extends Schema.TaggedError<StepReaderMissing>()("StepReaderMissing", {
	reason: Schema.String,
}) {}

/** A box this long in millimetres, 100 metres, comes from a damaged file, and drawing a grid under it takes forever. */
const LONGEST_SIDE = 100_000;

/** Reads `bytes`, a file of `format`. A STEP file is read in a worker, which ends with the read or its interruption. */
export const readPart = Effect.fnUntraced(function* (
	format: PartFormat,
	bytes: ArrayBuffer,
): Effect.fn.Return<Part, PartUnreadable | StepReaderMissing> {
	const { model, paints } = yield* readModel(format, bytes);
	const part = partOf(model, paints);
	if (part.box.isEmpty()) return yield* new PartUnreadable({ reason: "there is no shape in it" });
	const longest = Math.max(part.width, part.depth, part.height);
	// Written this way round so that a side that is no number is refused too.
	if (!(longest <= LONGEST_SIDE)) return yield* new PartUnreadable({ reason: "its size makes no sense" });
	return part;
});

/** `model` in the colours `paints`, with the space it takes up. */
export function partOf(model: Object3D, paints: Paints = new Map()): Part {
	const box = new Box3().setFromObject(model, true);
	const { x, y, z } = box.getSize(new Vector3());
	return { model, paints, bodies: bodiesOf(model), box, width: x, depth: y, height: z };
}

/** A file's shape, and the colours the file holds for it. */
type Model = { readonly model: Object3D; readonly paints: Paints };

function readModel(format: PartFormat, bytes: ArrayBuffer): Effect.Effect<Model, PartUnreadable | StepReaderMissing> {
	switch (format) {
		case "stl":
			return readStl(bytes);
		case "3mf":
			return Effect.try({ try: () => read3mf(bytes), catch: damaged });
		case "step":
			return readStep(bytes);
	}
}

/** The units a 3MF may count in, in millimetres. */
const MILLIMETRES: Readonly<Record<string, number>> = {
	micron: 0.001,
	millimeter: 1,
	centimeter: 10,
	inch: 25.4,
	foot: 304.8,
	meter: 1000,
};

/** The loader leaves the numbers as they are in the file, whatever the file counts in. */
function read3mf(bytes: ArrayBuffer): Model {
	const model = new ThreeMFLoader().parse(bytes);
	// The same file the loader takes its model from.
	const files = Object.entries(
		unzipSync(new Uint8Array(bytes), {
			filter: ({ name }) => /^3D\/[^/]*\.model$/.test(name) || SLICER_NAMES.test(name),
		}),
	);
	const written = files.find(([name]) => name.startsWith("3D/"))?.[1] ?? new Uint8Array();
	const slicer = files.find(([name]) => SLICER_NAMES.test(name))?.[1];
	if (slicer !== undefined) nameAsSlicer(model, { written: strFromU8(written), slicer: strFromU8(slicer) });
	const start = strFromU8(written.subarray(0, 4096));
	const unit = /<(?:\w+:)?model\b[^>]*\bunit=["'](\w+)["']/.exec(start)?.[1] ?? "millimeter";
	const scaled = new Group().add(model);
	scaled.scale.setScalar(MILLIMETRES[unit] ?? 1);
	drawTrianglesOnce(model);
	return { model: scaled, paints: paints3mf(model) };
}

/** Where PrusaSlicer, or Bambu Studio and OrcaSlicer, keep the names of what is on the plate. */
const SLICER_NAMES = /^Metadata\/(Slic3r_PE_model|model_settings)\.config$/;

/**
 * Gives each thing placed in `model` the name it has in `slicer`, the slicer's own list, by its number in `written`,
 * the 3MF's model: the loader keeps their order, but not their numbers.
 */
function nameAsSlicer(
	model: Object3D,
	{ written, slicer }: { readonly written: string; readonly slicer: string },
): void {
	const listed = new DOMParser().parseFromString(slicer, "application/xml").querySelectorAll("config > object");
	const names = new Map(
		[...listed].map((object) => [
			object.getAttribute("id"),
			object.querySelector(':scope > metadata[key="name"]')?.getAttribute("value") ?? "",
		]),
	);
	// A copy of a thing is an object of its own, which has that thing as its component and no name in the list.
	const copies = written.matchAll(
		/<(?:\w+:)?object\b[^>]*\bid=["'](\d+)["'][^>]*>\s*<(?:\w+:)?components>\s*<(?:\w+:)?component\b[^>]*\bobjectid=["'](\d+)["']/g,
	);
	const copied = new Map([...copies].map(([, copy = "", thing = ""]) => [copy, thing]));
	const placed = written
		.slice(written.lastIndexOf("<build"))
		.matchAll(/<(?:\w+:)?item\b[^>]*\bobjectid=["'](\d+)["']/g);
	for (const [place, [, number = ""]] of [...placed].entries()) {
		const item = model.children[place];
		if (item !== undefined) item.name ||= names.get(number) ?? names.get(copied.get(number) ?? "") ?? "";
	}
}

const readStl = Effect.fnUntraced(function* (bytes: ArrayBuffer): Effect.fn.Return<Model, PartUnreadable> {
	if (!isWholeStl(bytes)) return yield* new PartUnreadable({ reason: "it is not complete" });
	const model = yield* Effect.try({ try: () => new Mesh(new STLLoader().parse(bytes)), catch: damaged });
	return { model, paints: new Map() };
});

/** A binary STL says how many triangles follow; a text one ends by saying so. The loader checks neither. */
function isWholeStl(bytes: ArrayBuffer): boolean {
	const HEADER = 84;
	const TRIANGLE = 50;
	if (bytes.byteLength < HEADER) return false;
	const triangles = new DataView(bytes).getUint32(HEADER - 4, true);
	if (bytes.byteLength === HEADER + triangles * TRIANGLE) return true;
	const text = new TextDecoder();
	return text.decode(bytes.slice(0, 5)) === "solid" && text.decode(bytes.slice(-200)).includes("endsolid");
}

type StepSolid = SolidColours & {
	readonly name: string;
	readonly positions: Float32Array;
	readonly triangles: Uint32Array;
};
type StepAnswer =
	| { readonly solids: readonly StepSolid[] }
	| { readonly refused: string }
	| { readonly notLoaded: string };

/** A worker per file: ending it gives back the memory, which for a large STEP file is over a gigabyte. */
function readStep(bytes: ArrayBuffer): Effect.Effect<Model, PartUnreadable | StepReaderMissing> {
	return Effect.callback<Model, PartUnreadable | StepReaderMissing>((resume) => {
		const worker = new Worker(`${STEP_READER_PATH}/worker.js`);
		worker.onmessage = ({ data }: MessageEvent<StepAnswer>) => {
			worker.terminate();
			if ("solids" in data) resume(Effect.succeed(stepModel(data.solids)));
			else if ("refused" in data) resume(Effect.fail(new PartUnreadable({ reason: data.refused })));
			else resume(Effect.fail(new StepReaderMissing({ reason: data.notLoaded })));
		};
		worker.onerror = () => {
			worker.terminate();
			resume(Effect.fail(new StepReaderMissing({ reason: "The STEP reader could not be loaded." })));
		};
		worker.postMessage(bytes, [bytes]);
		return Effect.sync(() => worker.terminate());
	});
}

/** What programs write as the name of a solid that nobody named. */
const NO_NAME = /^(COMPOUND|SOLID|Open CASCADE STEP translator .*)$/;

function stepModel(solids: readonly StepSolid[]): Model {
	const model = new Group();
	const paints = new Map<Mesh, Paint>();
	for (const [place, solid] of solids.entries()) {
		const geometry = new BufferGeometry();
		geometry.setAttribute("position", new Float32BufferAttribute(solid.positions, 3));
		geometry.setIndex(new Uint32BufferAttribute(solid.triangles, 1));
		const mesh = new Mesh(geometry);
		const body = new Group().add(mesh);
		body.name = NO_NAME.test(solid.name) ? "" : solid.name;
		model.add(body);
		const paint = solidPaint(geometry, solid, bodyColour(place, solids.length));
		if (paint !== undefined) paints.set(mesh, paint);
	}
	return { model, paints };
}

/** What three.js throws names its own insides, so people are told what it comes down to. */
function damaged(): PartUnreadable {
	return new PartUnreadable({ reason: "it is damaged or not complete" });
}
