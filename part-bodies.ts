// The bodies of a part: the things its file places side by side, such as the parts on one plate.

import { Mesh, type Object3D } from "three";

/** One placed object of a file, which may be drawn with several meshes, and its name there, `""` without one. */
export type Body = { readonly name: string; readonly meshes: readonly Mesh[] };

/** The bodies of `model`, in the order of its file: the meshes of each stand in a group of their own. */
export function bodiesOf(model: Object3D): Body[] {
	const meshes = meshesOf(model);
	return [...new Set(meshes.map(({ parent }) => parent))].map((group) => {
		const own = meshes.filter(({ parent }) => parent === group);
		return { name: nameOf(own[0]), meshes: own };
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

/** The name nearest to `node`: its own, or that of what it is a piece of. */
function nameOf(node: Object3D | null | undefined): string {
	return node == null ? "" : node.name.trim() || nameOf(node.parent);
}
