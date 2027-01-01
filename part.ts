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
import type { PartFormat } from "./part-format.ts";
import { STEP_READER_PATH } from "./step-reader-path.ts";

/** A part as its file describes it, in millimetres with Z up. `box` is the space it takes up in its own file. */
export type Part = {
	readonly model: Object3D;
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
	const model = yield* readModel(format, bytes);
	const part = partOf(model);
	if (part.box.isEmpty()) return yield* new PartUnreadable({ reason: "there is no shape in it" });
	const longest = Math.max(part.width, part.depth, part.height);
	// Written this way round so that a side that is no number is refused too.
	if (!(longest <= LONGEST_SIDE)) return yield* new PartUnreadable({ reason: "its size makes no sense" });
	return part;
});

/** `model` with the space it takes up. */
export function partOf(model: Object3D): Part {
	const box = new Box3().setFromObject(model, true);
	const { x, y, z } = box.getSize(new Vector3());
	return { model, box, width: x, depth: y, height: z };
}

function readModel(
	format: PartFormat,
	bytes: ArrayBuffer,
): Effect.Effect<Object3D, PartUnreadable | StepReaderMissing> {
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
function read3mf(bytes: ArrayBuffer): Object3D {
	const model = new ThreeMFLoader().parse(bytes);
	// The same file the loader takes its model from.
	const files = unzipSync(new Uint8Array(bytes), { filter: ({ name }) => /^3D\/[^/]*\.model$/.test(name) });
	const start = strFromU8(Object.values(files)[0]?.subarray(0, 4096) ?? new Uint8Array());
	const unit = /<(?:\w+:)?model\b[^>]*\bunit=["'](\w+)["']/.exec(start)?.[1] ?? "millimeter";
	const scaled = new Group().add(model);
	scaled.scale.setScalar(MILLIMETRES[unit] ?? 1);
	return scaled;
}

const readStl = Effect.fnUntraced(function* (bytes: ArrayBuffer): Effect.fn.Return<Object3D, PartUnreadable> {
	if (!isWholeStl(bytes)) return yield* new PartUnreadable({ reason: "it is not complete" });
	return yield* Effect.try({ try: () => new Mesh(new STLLoader().parse(bytes)), catch: damaged });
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

type StepSolid = { readonly positions: Float32Array; readonly triangles: Uint32Array };
type StepAnswer =
	| { readonly solids: readonly StepSolid[] }
	| { readonly refused: string }
	| { readonly notLoaded: string };

/** A worker per file: ending it gives back the memory, which for a large STEP file is over a gigabyte. */
function readStep(bytes: ArrayBuffer): Effect.Effect<Object3D, PartUnreadable | StepReaderMissing> {
	return Effect.callback<Object3D, PartUnreadable | StepReaderMissing>((resume) => {
		const worker = new Worker(`${STEP_READER_PATH}/worker.js`);
		worker.onmessage = ({ data }: MessageEvent<StepAnswer>) => {
			worker.terminate();
			if ("solids" in data) resume(Effect.succeed(new Group().add(...data.solids.map(solidMesh))));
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

function solidMesh({ positions, triangles }: StepSolid): Mesh {
	const geometry = new BufferGeometry();
	geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
	geometry.setIndex(new Uint32BufferAttribute(triangles, 1));
	return new Mesh(geometry);
}

/** What three.js throws names its own insides, so people are told what it comes down to. */
function damaged(): PartUnreadable {
	return new PartUnreadable({ reason: "it is damaged or not complete" });
}
