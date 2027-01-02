// The one kind, and how a session's agent and the pages showing the session speak. Data only: every facet imports it.
//
// The kind: a 3D view (`j10t.viewer-3d.view`), a pane that shows one part file of one machine. It keeps only which file
// that is, and which holds the version before it. Whoever looks at it reads the file through Roam's Files, as themselves.

import {
	arr,
	bool,
	editor,
	type IdOf,
	int,
	method,
	obj,
	opt,
	participant,
	Session,
	SessionId,
	type Static,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FilePath } from "@earendil-works/pi-roam/v1/files";
import { messages } from "./messages.ts";
import { viewerPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

/** A file by its machine and its full path there. */
export const FileOnMachine = obj({ machine: MachineId, path: FilePath });
export type FileOnMachine = Static<typeof FileOnMachine>;

const ShownV1 = obj({ file: opt(FileOnMachine) });

/** What a view shows: `file`, absent until one is chosen, and the version before it in `old`, if it was given one. */
export const Shown = obj({ file: opt(FileOnMachine), old: opt(FileOnMachine) });
export type Shown = Static<typeof Shown>;

/** A view's one page view. */
export const PartView = viewerPlugin.view("part");

/** The view before it could take an old version: what is below changes it. */
export const ViewKindV1 = viewerPlugin.thing("view", {
	version: 1,
	make: { atLeast: editor },
	state: { shown: ShownV1 },
	methods: {
		/** Chooses the file, which need not be there yet. Refused (`notAPart`) for one that is no STL, 3MF or STEP. */
		show: method(FileOnMachine),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["shown"], atLeast: viewer },
		write: { label: messages.message("tickWrite"), gives: ["read", "show"], atLeast: participant },
	},
});

/** A 3D view: which file it shows, with the version before it if it was given one, and a method choosing them. */
export const ViewKind = ViewKindV1.evolve((edit) =>
	edit.state("shown", Shown).args("show", obj({ machine: MachineId, path: FilePath, old: opt(FileOnMachine) })),
);

export type ViewId = IdOf<typeof ViewKind>;
export const ViewId = str<ViewId>();

/** An agent's wish to every page that shows its session: bring `view` to the front, and say what became of `file`. */
export const Ask = obj({ ask: int(), view: ViewId, file: FileOnMachine });
export type Ask = Static<typeof Ask>;

/** Whether the view of `ask` is in front on one page. */
export const PageAnswer = obj({ ask: int(), inFront: bool() });
export type PageAnswer = Static<typeof PageAnswer>;

/** What one page made of a file: it drew the part, or `error` says why not, in the words its pane shows. */
export const Drawing = obj({ drawn: bool(), error: opt(str({ max: 1000 })) });
export type Drawing = Static<typeof Drawing>;

/** The `Drawing` of the file of `ask` on one page that has its view in front. */
export const PageDrawing = obj({ ask: int(), drawing: Drawing });
export type PageDrawing = Static<typeof PageDrawing>;

/** Held by each page that shows the session, on the session's worker. */
export const ChatPage = viewerPlugin.remote(
	"chat-page",
	{
		version: 2,
		params: { session: SessionId },
		hostAddress: ({ session }) => Session({ session }),
		admission: obj({}),
		state: { asks: arr(Ask) },
		methods: { answer: method(PageAnswer), drew: method(PageDrawing) },
		// The agent thing's own tick: everyone who sees the session.
		ticks: { read: { gives: ["asks", "answer", "drew"] } },
	},
	// A page that went on to another session is gone at once: it can't answer.
	{ linger: false },
);
