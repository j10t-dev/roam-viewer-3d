import { lastName } from "@earendil-works/pi-roam/v1";

/** The kinds of part file a 3D view opens. */
export type PartFormat = "stl" | "3mf" | "step";

const FORMAT_OF_EXTENSION: ReadonlyMap<string, PartFormat> = new Map([
	["stl", "stl"],
	["3mf", "3mf"],
	["step", "step"],
	["stp", "step"],
]);

/** The format file `path` has by its name; `undefined` for a file a 3D view can't open. */
export function partFormat(path: string): PartFormat | undefined {
	return FORMAT_OF_EXTENSION.get(lastName(path).split(".").at(-1)?.toLowerCase() ?? "");
}
