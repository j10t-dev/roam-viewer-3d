// The one kind: a 3D view (`j10t.viewer-3d.view`), a pane that shows one part file of one machine. It keeps only which
// file that is. Whoever looks at it reads the file through Roam's Files, as themselves. Data only: every facet imports it.

import { editor, type IdOf, method, obj, opt, participant, type Static, str, viewer } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FilePath } from "@earendil-works/pi-roam/v1/files";
import { messages } from "./messages.ts";
import { viewerPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** A file by its machine and its full path there. */
export const FileOnMachine = obj({ machine: MachineId, path: FilePath });
export type FileOnMachine = Static<typeof FileOnMachine>;

/** What a view shows; `file` is absent until one is chosen. */
export const Shown = obj({ file: opt(FileOnMachine) });

/** A view's one page view. */
export const PartView = viewerPlugin.view("part");

/** A 3D view: which file it shows, and a method choosing another. */
export const ViewKind = viewerPlugin.thing("view", {
	version: 1,
	make: { atLeast: editor },
	state: { shown: Shown },
	methods: {
		/** Chooses the file, which need not be there yet. Refused (`notAPart`) for one that is no STL, 3MF or STEP. */
		show: method(FileOnMachine),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["shown"], atLeast: viewer },
		write: { label: messages.message("tickWrite"), gives: ["read", "show"], atLeast: participant },
	},
});

export type ViewId = IdOf<typeof ViewKind>;
export const ViewId = str<ViewId>();
