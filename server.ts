// The view on the server: which file each shows, a value the base stores with it, and the STEP reader's files.

// roam-test: keeps no state (what a view shows is a stored value of its thing)

import { defineFacet, invalid } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Shown, ViewKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { partFormat } from "./part-format.ts";
import { viewerPlugin } from "./plugin.ts";
import { serveStepReader } from "./step-reader.ts";

/** Version 2: the file may come with the version before it. What version 1 stored is a version 2 without one. */
const ShownValue = viewerPlugin.thingValue(ViewKind, "shown", {
	version: 2,
	schema: Shown,
	empty: {},
	migrate: (stored) => stored as Shown,
});

export default defineFacet((host) => {
	serveStepReader(host);
	thingServer(host, ViewKind, {
		values: [ShownValue],
		implement: ({ thing, self }) => {
			const shown = ShownValue.at(self, thing);
			return {
				shown: () => shown.value,
				show: async ({ machine, path, old }, ctx) => {
					const other = [path, old?.path].find((each) => each !== undefined && partFormat(each) === undefined);
					if (other !== undefined) {
						throw invalid("args", `viewer-3d: ${other} is no STL, 3MF or STEP file`, {
							message: messages.message("notAPart"),
						});
					}
					await shown.update(() => ({ file: { machine, path }, ...(old === undefined ? {} : { old }) }), ctx);
					return null;
				},
			};
		},
	});
});
