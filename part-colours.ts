// What colour each mesh of a part is drawn in: the colours its file holds, and where it holds none, one for each of
// several bodies. A mesh given none is drawn in the plain colour.

import {
	BufferAttribute,
	type BufferGeometry,
	Color,
	Loader,
	Mesh,
	MeshPhongMaterial,
	MeshStandardMaterial,
	type Object3D,
} from "three";

/** A mesh's colour: one for all of it, or `corners`, the ones its geometry holds for each corner. */
export type Paint = Color | "corners";

export type Paints = ReadonlyMap<Mesh, Paint>;

/** What a part, or a face of it, is drawn in when nothing says otherwise. */
export const PLASTIC = new Color(0xe8863a);

/** Calm colours, each next to one unlike it, told apart on a dark and a light page. */
const BODY_COLOURS = [0x6c9bd1, 0xcfae72, 0xa98ac4, 0x8db476, 0xc97f8d, 0x5fb0ae, 0xa7adba].map(
	(hex) => new Color(hex),
);

/** An RGB colour in linear light, which is what OpenCascade gives. */
type Rgb = readonly [number, number, number];

/** The colours a STEP file holds for one solid: for all of it, and for runs of its triangles. */
export type SolidColours = {
	readonly colour?: Rgb | undefined;
	readonly faces: readonly { readonly first: number; readonly last: number; readonly colour: Rgb }[];
};

/** The colour for the body at `place` among `bodies`, where the file gives it none. A single body gets none. */
export function bodyColour(place: number, bodies: number): Color | undefined {
	return bodies < 2 ? undefined : BODY_COLOURS[place % BODY_COLOURS.length];
}

/**
 * The colour of one solid of a STEP file, `body` where the file gives the whole solid none. Where faces have their own,
 * they are put into `geometry`.
 */
export function solidPaint(
	geometry: BufferGeometry,
	{ colour, faces }: SolidColours,
	body: Color | undefined,
): Paint | undefined {
	const whole = colour === undefined ? body : new Color(...colour);
	const { index } = geometry;
	if (faces.length === 0 || index === null) return whole;
	const corners = new BufferAttribute(new Float32Array(geometry.getAttribute("position").count * 3), 3);
	const rest = whole ?? PLASTIC;
	for (let corner = 0; corner < corners.count; corner++) corners.setXYZ(corner, rest.r, rest.g, rest.b);
	for (const face of faces) {
		for (let at = face.first * 3; at < (face.last + 1) * 3; at++) corners.setXYZ(index.getX(at), ...face.colour);
	}
	geometry.setAttribute("color", corners);
	return "corners";
}

/**
 * The colours of the meshes the 3MF loader made: what it put on them, else their body's. A body is one placed object,
 * which the loader may draw with several meshes. Pictures wrapped round a part are not drawn.
 */
export function paints3mf(model: Object3D): Paints {
	const meshes = meshesOf(model);
	const bodies = [...new Set(meshes.map(({ parent }) => parent))];
	return new Map(
		meshes.flatMap((mesh): [Mesh, Paint][] => {
			const paint = loaderPaint(mesh) ?? bodyColour(bodies.indexOf(mesh.parent), bodies.length);
			return paint === undefined ? [] : [[mesh, paint]];
		}),
	);
}

/**
 * The loader draws a body's triangles that name no colour as all its triangles, over the coloured ones, which then
 * flicker. Takes the coloured ones out of that mesh again.
 */
export function drawTrianglesOnce(model: Object3D): void {
	for (const mesh of meshesOf(model)) {
		const coloured = (mesh.parent?.children ?? []).filter(
			(other): other is Mesh => other instanceof Mesh && loaderPaint(other) !== undefined,
		);
		if (coloured.length === 0 || loaderPaint(mesh) !== undefined || mesh.geometry.index === null) continue;
		const drawn = new Set(coloured.flatMap(({ geometry }) => trianglesOf(geometry)).map(({ place }) => place));
		const rest = trianglesOf(mesh.geometry).filter(({ place }) => !drawn.has(place));
		mesh.geometry.setIndex(rest.flatMap(({ corners }) => corners));
	}
}

/** The colour the loader put on `mesh`, if the file holds one. */
function loaderPaint({ material }: Mesh): Paint | undefined {
	// The two kinds it makes. It names the one it gives a mesh that has no colour.
	if (!(material instanceof MeshPhongMaterial || material instanceof MeshStandardMaterial)) return undefined;
	if (material.name === Loader.DEFAULT_MATERIAL_NAME || material.map !== null) return undefined;
	return material.vertexColors ? "corners" : material.color;
}

/** Each triangle of `geometry`: which corners it has, and where those are. */
function trianglesOf(geometry: BufferGeometry): { readonly corners: number[]; readonly place: string }[] {
	const { index } = geometry;
	const position = geometry.getAttribute("position");
	return Array.from({ length: (index ?? position).count / 3 }, (_, triangle) => {
		const corners = [0, 1, 2]
			.map((corner) => triangle * 3 + corner)
			.map((at) => (index === null ? at : index.getX(at)));
		const place = corners.map((at) => `${position.getX(at)} ${position.getY(at)} ${position.getZ(at)}`).join();
		return { corners, place };
	});
}

/** The meshes of `model`, in the order of its file. */
export function meshesOf(model: Object3D): Mesh[] {
	const meshes: Mesh[] = [];
	model.traverse((node) => {
		if (node instanceof Mesh) meshes.push(node);
	});
	return meshes;
}
