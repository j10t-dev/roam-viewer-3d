// What of a part lies under a piece of the screen, as a person saw it at one moment: which of its bodies and where on
// them. Worked out without the graphics card, as by the time it is asked the view may show something else, or be gone.

import type { Area, DrawnAt } from "j10t-page-drawing/contract.web";
import { Box3, type BufferGeometry, Matrix4, type Mesh, Ray, Triangle, Vector3, Vector4 } from "three";
import type { Part } from "./part.ts";
import type { Body } from "./part-bodies.ts";
import { facingWords, type Point, tenths } from "./part-notes.ts";

/** A part as it shows at one moment. */
export type PartSeen = {
	readonly part: Part;
	/** The version before, where what was taken away since is laid over the part. */
	readonly old?: Part | undefined;
	/** Where the canvas is in the window. */
	readonly canvas: Area;
	/** From the file's millimetres to the canvas: across and up from -1 to 1. */
	readonly toCanvas: Matrix4;
};

/** How many bodies are told of those under one mark. */
const MOST_TOLD = 8;

/** Says what of `seen`, a part from the file named `file`, lies under an area: each body in words, the most covered first. */
export function whatIsSeen(seen: PartSeen, file: string): DrawnAt {
	const words = (what: Body | typeof TAKEN): string =>
		what === TAKEN ? what : bodyWords(what, seen.part.bodies, file);
	return (area) => {
		if (area.width === 0 && area.height === 0) return spotWords(hitsNear(seen, area), words);
		const under = bodiesUnder(seen, area);
		const told = under
			.slice(0, MOST_TOLD)
			.map(({ what, space }) => `${words(what)}, ${spaceWords(space)} in the file's millimetres`);
		const more = under.length - told.length;
		return more === 0 ? told : [...told, `${more} more ${more === 1 ? "body" : "bodies"}`];
	};
}

/** Stands for all that only the old version has. */
const TAKEN = "what was taken away since the old version laid over it";

/** A side of a body, or of what was taken away, where a look meets it: where that is and which way it faces. */
type Hit = { readonly what: Body | typeof TAKEN; readonly at: Vector3; readonly facing: Point };

function spotWords(near: ReturnType<typeof hitsNear>, words: (what: Hit["what"]) => string): string[] {
	const [first] = near.hits;
	if (first === undefined) return [];
	if (near.isBeside) return [`just beside ${words(first.what)}`];
	const told = near.hits.map(
		({ what, at, facing }) =>
			`${words(what)}, at ${pointWords(at)} in the file's millimetres, on a side that faces ${facingWords(facing)}`,
	);
	return [told.join("; behind it ")];
}

/** How far from a body, in pixels, an arrow still points at it. */
const BESIDE = 16;

/** What a look at `spot` meets, the nearest first; where it meets nothing, what the look beside it does. */
function hitsNear(seen: PartSeen, spot: Area): { readonly hits: readonly Hit[]; readonly isBeside: boolean } {
	const { canvas } = seen;
	const isOnCanvas =
		spot.left >= canvas.left &&
		spot.left <= canvas.left + canvas.width &&
		spot.top >= canvas.top &&
		spot.top <= canvas.top + canvas.height;
	if (!isOnCanvas) return { hits: [], isBeside: false };
	const count = 2 * BESIDE + 1;
	const met = look(seen, {
		across: { first: spot.left - BESIDE, step: 1, count },
		down: { first: spot.top - BESIDE, step: 1, count },
	});
	const away = (place: number): number => Math.hypot((place % count) - BESIDE, Math.floor(place / count) - BESIDE);
	const nearest = met
		.map((hits, place) => ({ hits, away: away(place) }))
		.filter((near) => near.hits.length > 0 && near.away <= BESIDE)
		.reduce((one, other) => (other.away < one.away ? other : one), { hits: [], away: BESIDE + 1 } as {
			readonly hits: readonly Hit[];
			readonly away: number;
		});
	return { hits: nearest.hits, isBeside: nearest.away > 0 };
}

/** What lies under an area: how many of the looks at it met it, and the space those take up. */
type Under = { readonly what: Hit["what"]; readonly looks: number; readonly space: Box3 };

/** How many looks go across an area, and how many down it. */
const LOOKS = 32;

/** What shows under `area`, the most covered first: found by looking at spots spread evenly over it. */
function bodiesUnder(seen: PartSeen, area: Area): Under[] {
	const { canvas } = seen;
	const across = placesAlong(area.left, area.width, { from: canvas.left, to: canvas.left + canvas.width });
	const down = placesAlong(area.top, area.height, { from: canvas.top, to: canvas.top + canvas.height });
	if (across === undefined || down === undefined) return [];
	const under = new Map<Hit["what"], { looks: number; readonly space: Box3 }>();
	for (const { what, at } of look(seen, { across, down }).flat()) {
		const known = under.get(what) ?? { looks: 0, space: new Box3() };
		known.looks++;
		known.space.expandByPoint(at);
		under.set(what, known);
	}
	return [...under].map(([what, found]) => ({ what, ...found })).sort((one, other) => other.looks - one.looks);
}

/** Where looks go along one side of an area, evenly: in pixels of the window, or from -1 to 1 on the canvas. */
type Places = { readonly first: number; readonly step: number; readonly count: number };

/** The places for looks at what of a side from `start`, `length` long, is on the canvas, if any is. */
function placesAlong(
	start: number,
	length: number,
	canvas: { readonly from: number; readonly to: number },
): Places | undefined {
	const first = Math.max(start, canvas.from);
	const shared = Math.min(start + length, canvas.to) - first;
	// A straight line has no width, or no height.
	if (length === 0) return shared < 0 ? undefined : { first, step: 1, count: 1 };
	const step = shared / LOOKS;
	return shared <= 0 ? undefined : { first: first + step / 2, step, count: LOOKS };
}

/** A look from the eye, and the nearest side it has met. */
type Look = {
	readonly ray: Ray;
	away: number;
	met?: { readonly body: Body; readonly at: Vector3; readonly facing: Point };
};

/** How far before the part, in millimetres, something taken away has to lie: less could be the same surface. */
const CLEARLY_BEFORE = 0.1;

/** What each look meets, row by row, the nearest first: of the part, and before it of what was taken away. */
function look(
	{ part, old, canvas, toCanvas }: PartSeen,
	places: { readonly across: Places; readonly down: Places },
): Hit[][] {
	const across = {
		...places.across,
		first: ((places.across.first - canvas.left) / canvas.width) * 2 - 1,
		step: (places.across.step / canvas.width) * 2,
	};
	const down = {
		...places.down,
		first: 1 - ((places.down.first - canvas.top) / canvas.height) * 2,
		step: (-places.down.step / canvas.height) * 2,
	};
	const fromCanvas = toCanvas.clone().invert();
	const met = (bodies: readonly Body[]): Look[] => {
		const looks = Array.from({ length: across.count * down.count }, (_, place): Look => {
			const x = across.first + (place % across.count) * across.step;
			const y = down.first + Math.floor(place / across.count) * down.step;
			const origin = new Vector3(x, y, -1).applyMatrix4(fromCanvas);
			const direction = new Vector3(x, y, 1).applyMatrix4(fromCanvas).sub(origin).normalize();
			// Nothing shows beside the canvas.
			const isOnCanvas = Math.abs(x) <= 1 && Math.abs(y) <= 1;
			return { ray: new Ray(origin, direction), away: isOnCanvas ? Number.POSITIVE_INFINITY : 0 };
		});
		for (const body of bodies) for (const mesh of body.meshes) meet(mesh, body, { looks, across, down, toCanvas });
		return looks;
	};
	const before = old === undefined ? [] : met(old.bodies);
	return met(part.bodies).map((now, place) => {
		const taken = before[place];
		const isTaken = taken?.met !== undefined && taken.away < now.away - CLEARLY_BEFORE;
		return [
			...(isTaken && taken.met !== undefined ? [{ ...taken.met, what: TAKEN } as const] : []),
			...(now.met === undefined ? [] : [{ ...now.met, what: now.met.body }]),
		];
	});
}

/** Tells each look that meets a side of `mesh` nearer than before. Only the looks around a triangle are tried on it. */
function meet(
	{ geometry, matrixWorld }: Mesh,
	body: Body,
	{
		looks,
		across,
		down,
		toCanvas,
	}: { readonly looks: readonly Look[]; readonly across: Places; readonly down: Places; readonly toCanvas: Matrix4 },
): void {
	const meshToCanvas = new Matrix4().multiplyMatrices(toCanvas, matrixWorld);
	if (isBeside(geometry, meshToCanvas, { across, down })) return;
	const position = geometry.getAttribute("position");
	const { elements } = meshToCanvas;
	const [xx = 0, xy = 0, , xw = 0, yx = 0, yy = 0, , yw = 0, zx = 0, zy = 0, , zw = 0, ox = 0, oy = 0, , ow = 0] =
		elements;
	// A mirrored body has its triangles the other way round.
	const [second, third] = matrixWorld.determinant() < 0 ? [2, 1] : [1, 2];
	const triangle = new Triangle();
	const at = new Vector3();
	const corners = cornersOf(geometry);
	for (let corner = 0; corner < corners.count; corner += 3) {
		let left = Number.POSITIVE_INFINITY;
		let right = Number.NEGATIVE_INFINITY;
		let bottom = Number.POSITIVE_INFINITY;
		let top = Number.NEGATIVE_INFINITY;
		for (let place = corner; place < corner + 3; place++) {
			const vertex = corners.at(place);
			const x = position.getX(vertex);
			const y = position.getY(vertex);
			const z = position.getZ(vertex);
			const w = xw * x + yw * y + zw * z + ow;
			// Beside or behind the eye: it may show anywhere.
			const isBehind = w <= 0;
			const shownX = (xx * x + yx * y + zx * z + ox) / w;
			const shownY = (xy * x + yy * y + zy * z + oy) / w;
			left = isBehind ? Number.NEGATIVE_INFINITY : Math.min(left, shownX);
			right = isBehind ? Number.POSITIVE_INFINITY : Math.max(right, shownX);
			bottom = isBehind ? Number.NEGATIVE_INFINITY : Math.min(bottom, shownY);
			top = isBehind ? Number.POSITIVE_INFINITY : Math.max(top, shownY);
		}
		const [fromColumn, toColumn] = between(across, left, right);
		const [fromRow, toRow] = between(down, bottom, top);
		if (fromColumn > toColumn || fromRow > toRow) continue;
		triangle.a.fromBufferAttribute(position, corners.at(corner)).applyMatrix4(matrixWorld);
		triangle.b.fromBufferAttribute(position, corners.at(corner + second)).applyMatrix4(matrixWorld);
		triangle.c.fromBufferAttribute(position, corners.at(corner + third)).applyMatrix4(matrixWorld);
		for (let row = fromRow; row <= toRow; row++)
			for (let column = fromColumn; column <= toColumn; column++) {
				const look = looks[row * across.count + column];
				if (look?.ray.intersectTriangle(triangle.a, triangle.b, triangle.c, true, at) == null) continue;
				const away = look.ray.origin.distanceTo(at);
				if (away >= look.away) continue;
				look.away = away;
				look.met = { body, at: at.clone(), facing: triangle.getNormal(new Vector3()) };
			}
	}
}

/** The first and last of `places` between `from` and `to`; the first after the last if there is none. */
function between({ first, step, count }: Places, from: number, to: number): readonly [number, number] {
	const [one, other] = [(from - first) / step, (to - first) / step];
	return [Math.max(0, Math.ceil(Math.min(one, other))), Math.min(count - 1, Math.floor(Math.max(one, other)))];
}

/** Whether all of `geometry` shows where no look goes, which spares trying its triangles. */
function isBeside(
	geometry: BufferGeometry,
	meshToCanvas: Matrix4,
	{ across, down }: { readonly across: Places; readonly down: Places },
): boolean {
	if (geometry.boundingBox === null) geometry.computeBoundingBox();
	const { min, max } = geometry.boundingBox ?? new Box3();
	const corners = [min.x, max.x].flatMap((x) =>
		[min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector4(x, y, z, 1).applyMatrix4(meshToCanvas))),
	);
	if (corners.some(({ w }) => w <= 0)) return false;
	const misses = (places: Places, shown: readonly number[]): boolean => {
		const [first, last] = between(places, Math.min(...shown), Math.max(...shown));
		return first > last;
	};
	return (
		misses(
			across,
			corners.map(({ x, w }) => x / w),
		) ||
		misses(
			down,
			corners.map(({ y, w }) => y / w),
		)
	);
}

/** The corners of a mesh's triangles, three for each, as places among its points. */
function cornersOf({ index, attributes }: BufferGeometry): { readonly count: number; at(corner: number): number } {
	return index === null
		? { count: attributes.position?.count ?? 0, at: (corner) => corner }
		: { count: index.count, at: (corner) => index.getX(corner) };
}

/** `body` of the file named `file`, which has these `bodies`: by its name, or by its place where it has none. */
function bodyWords(body: Body, bodies: readonly Body[], file: string): string {
	const inFile = `in ${quoted(file)}`;
	if (bodies.length === 1) return body.name === "" ? quoted(file) : `${quoted(body.name)} ${inFile}`;
	const place = `body ${bodies.indexOf(body) + 1} of ${bodies.length} ${inFile}`;
	return body.name === "" ? place : `${quoted(body.name)} (${place})`;
}

/** A name from a file, which may hold anything, as one short piece of a sentence. */
function quoted(name: string): string {
	const plain = [...name.replace(/\s+/g, " ").replaceAll('"', "'").trim()];
	return `"${plain.length > 100 ? `${plain.slice(0, 99).join("")}…` : plain.join("")}"`;
}

const AXES = ["x", "y", "z"] as const;

function pointWords(point: Point): string {
	return AXES.map((axis) => `${axis.toUpperCase()} ${tenths(point[axis])}`).join(", ");
}

/** How far `space` goes along each axis; along one where it goes nowhere, where that is. */
function spaceWords({ min, max }: Box3): string {
	return AXES.map((axis) => {
		const [from, to] = [tenths(min[axis]), tenths(max[axis])];
		return `${axis.toUpperCase()} ${from === to ? from : `${from} to ${to}`}`;
	}).join(", ");
}
