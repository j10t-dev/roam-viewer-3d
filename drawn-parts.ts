// What the canvases of this plugin show, for a plugin that lets people draw on the page: it is told what of a part lies
// under a mark (`j10t-page-drawing/contract.web`).

import type { CanvasReader } from "j10t-page-drawing/contract.web";
import { viewerPlugin } from "./plugin.ts";
import { type PartSeen, whatIsSeen } from "./seen-part.ts";

/** The canvases on the page with a part, and how to get what each shows now, from the file named `file`. */
const drawn = new WeakMap<HTMLCanvasElement, { readonly file: string; readonly seen: () => PartSeen | undefined }>();

/** Lets `canvas` be asked what it shows, until the function it answers is called. */
export function tellWhatIsDrawn(
	canvas: HTMLCanvasElement,
	shows: { readonly file: string; readonly seen: () => PartSeen | undefined },
): () => void {
	drawn.set(canvas, shows);
	return () => void drawn.delete(canvas);
}

export const PartReader: CanvasReader = {
	reader: viewerPlugin.id("part"),
	hold: (canvas) => {
		const shows = drawn.get(canvas);
		const seen = shows?.seen();
		if (shows === undefined || seen === undefined) return undefined;
		const drawnAt = whatIsSeen(seen, shows.file);
		return (area) => {
			const told = drawnAt(area);
			const now = shows.seen();
			const isOlder = told.length > 0 && now !== undefined && now.part !== seen.part;
			return isOlder ? [...told, "the file was saved again after the page was held still"] : told;
		};
	},
};
