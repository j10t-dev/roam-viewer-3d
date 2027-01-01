// What changed between two versions of a part, drawn by the graphics card: the new part in grey where it is as it was
// and in green where it was added, and what was taken away from the old one see-through in coral. Both keep the place
// they have in their files.
//
// Whether a spot of the new part was in the old one is counted for each pixel, in its stencil: how often the line of
// sight, going on from there, comes out of the old part, less how often it goes into it. Counted behind the spot and not
// before it, this is right from inside the old part as well. It needs no shape worked out beforehand, so it takes a large
// file, but it does need closed surfaces, which a part to print has.

import {
	AlwaysStencilFunc,
	BackSide,
	type BufferGeometry,
	DecrementWrapStencilOp,
	EqualStencilFunc,
	FrontSide,
	Group,
	IncrementWrapStencilOp,
	type Material,
	type Matrix4,
	Mesh,
	MeshStandardMaterial,
	type MeshStandardMaterialParameters,
	NotEqualStencilFunc,
	type Side,
} from "three";

/** The colours of what was added, what was taken away and what is as it was. */
export const CHANGE_COLOURS = { added: "#2fa84f", taken: "#ff5a4a", same: "#a3a8b0" } as const;

/** One mesh of a part: its shape, and where that is in the part's file. */
export type Piece = { readonly geometry: BufferGeometry; readonly matrixWorld: Matrix4 };

/** What the new part itself is drawn with: grey, and only where the old part was. Goes with `changesOf`. */
export function unchangedMaterial(): Material {
	return new MeshStandardMaterial({
		...LOOK,
		color: CHANGE_COLOURS.same,
		stencilWrite: true,
		stencilFunc: NotEqualStencilFunc,
		stencilRef: 0,
	});
}

/** All else that shows what changed from `old` to `now`, in the files' own axes. */
export function changesOf(now: readonly Piece[], old: readonly Piece[]): Group {
	const added = new MeshStandardMaterial({
		...LOOK,
		color: CHANGE_COLOURS.added,
		stencilWrite: true,
		stencilFunc: EqualStencilFunc,
		stencilRef: 0,
	});
	const unseen = { ...LOOK, colorWrite: false } as const;
	return new Group().add(
		// Where the line of sight meets the new part, a hair further on: inside it, and behind an old surface at the same
		// place. Then the old surfaces behind that, counted. Both come before the part itself.
		...drawn(now, aHairFurther(new MeshStandardMaterial(unseen)), -2),
		...drawn(old, counting(FrontSide), -1),
		...drawn(old, counting(BackSide), -1),
		...drawn(now, added, 0),
		// What sticks out of the new part. First its nearest surface alone, unseen, so that none behind shows through.
		...drawn(old, aHairFurther(new MeshStandardMaterial({ ...unseen, transparent: true })), 1),
		...drawn(old, aHairFurther(new MeshStandardMaterial(TAKEN)), 2),
	);
}

const LOOK: MeshStandardMaterialParameters = { roughness: 0.62, flatShading: true };
const TAKEN: MeshStandardMaterialParameters = {
	...LOOK,
	color: CHANGE_COLOURS.taken,
	transparent: true,
	opacity: 0.6,
	depthWrite: false,
};

function drawn(pieces: readonly Piece[], material: Material, order: number): Mesh[] {
	return pieces.map(({ geometry, matrixWorld }) => {
		const mesh = new Mesh(geometry, material);
		mesh.applyMatrix4(matrixWorld);
		mesh.renderOrder = order;
		return mesh;
	});
}

/** Adds one to a pixel's count for each back surface, or takes one off for each front surface, that is hidden. */
function counting(side: Side): Material {
	return new MeshStandardMaterial({
		...LOOK,
		side,
		colorWrite: false,
		depthWrite: false,
		stencilWrite: true,
		stencilFunc: AlwaysStencilFunc,
		stencilZFail: side === BackSide ? IncrementWrapStencilOp : DecrementWrapStencilOp,
	});
}

/**
 * Draws with `material` a hair further from the eye, a third of a pixel's width: two versions of a file seldom have the
 * same surface at the very same numbers.
 */
function aHairFurther(material: Material): Material {
	material.onBeforeCompile = (shader) => {
		shader.vertexShader = shader.vertexShader.replace(
			"#include <project_vertex>",
			"#include <project_vertex>\n\tgl_Position = projectionMatrix * vec4(mvPosition.xyz * 1.0003, 1.0);",
		);
	};
	material.customProgramCacheKey = () => "a-hair-further";
	return material;
}
