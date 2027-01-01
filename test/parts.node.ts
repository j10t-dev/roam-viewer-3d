// The test parts' bytes, read where there are files: an L-shaped bracket, 30 mm wide, 20 deep and 10 high.

import { readFile } from "node:fs/promises";

/** Part `name` of `test/parts`, in base64: what crosses to the page is plain data. */
export async function partBytes(name: string): Promise<string> {
	return (await readFile(new URL(`parts/${name}`, import.meta.url))).toString("base64");
}
