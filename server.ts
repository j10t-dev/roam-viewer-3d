// The view on the server: which file each shows, a value the base stores with it, and the STEP reader's files.

// roam-test: keeps no state (what a view shows is a stored value of its thing)

import { defineFacet, invalid } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Shown, ViewKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { partFormat } from "./part-format.ts";
import { viewerPlugin } from "./plugin.ts";
import { serveStepReader } from "./step-reader.ts";

const ShownValue = viewerPlugin.thingValue(ViewKind, "shown", { version: 1, schema: Shown, empty: {} });

export default defineFacet((host) => {
	serveStepReader(host);
	thingServer(host, ViewKind, {
		values: [ShownValue],
		implement: ({ thing, self }) => {
			const shown = ShownValue.at(self, thing);
			return {
				shown: () => shown.value,
				show: async (file, ctx) => {
					if (partFormat(file.path) === undefined) {
						throw invalid("args", `viewer-3d: ${file.path} is no STL, 3MF or STEP file`, {
							message: messages.message("notAPart"),
						});
					}
					await shown.update(() => ({ file }), ctx);
					return null;
				},
			};
		},
	});
});
