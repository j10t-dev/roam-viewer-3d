// The view for the session's agents: one tool that shows people a part file, and says whether they see it and whether it
// could be drawn. It reads and writes no file itself: the pages do.

import {
	agentTool,
	bool,
	type Context,
	type Ctx,
	contribute,
	defineFacet,
	idOf,
	invalid,
	obj,
	opt,
	type PiRoamPrincipal,
	resolvedPath,
	type Static,
	str,
	ThingsList,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FilePath } from "@earendil-works/pi-roam/v1/files";
import { conversationKey, type Location } from "@earendil-works/pi-roam/v1/harness";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	makeAsAgents,
	SessionHarness,
	type SessionObjects,
	Shows,
	thingHarness,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ChatPages, DRAW_WAIT_MS, type OnPages, serveChatPages } from "./chat-pages.ts";
import { ViewId, ViewKind } from "./contract.ts";
import { partFormat } from "./part-format.ts";
import { viewerPlugin } from "./plugin.ts";

const THINGS = agentTool(Workspace.name, "things");
const SHOW = agentTool(ViewKind.name, "show");

/** Told to every agent that has the tool: one that used it before in a conversation doesn't read up on it again. */
const WHEN_CHANGED = {
	key: "viewer-3d",
	render: () =>
		"3D parts: before you change a part, keep a copy of its file. Then show the new one with the copy as `old` " +
		`(tools.${SHOW}({ path, old })), so that people can switch on what changed.`,
};

export default defineFacet((host) => {
	serveChatPages(host);
	// The tool reads where the conversation works from the open harness, a registry only a host-lifetime object reads.
	contribute(host, viewerPlugin.id("agent"), (self) => {
		const harness = self.registry(SessionHarness);
		// Only where people added a 3D view: in their session, or in a workspace above it.
		thingHarness(self, ViewKind, (views) =>
			views.length > 0 ? { prompt: [WHEN_CHANGED] } : { kindTools: "withheld" },
		);
		thingTools(self, ViewKind, {
			description: "3D views: a pane where people turn a part around, from an STL, 3MF or STEP file it follows.",
			tools: ({ here }) => [
				showTool(here, async (conversation, context) =>
					harness.value?.location(conversationKey(conversation), context),
				),
			],
		});
	});
});

type LocationOf = (
	conversation: Parameters<typeof conversationKey>[0],
	context: Context,
) => Promise<Location | undefined>;

/** j10t__viewer_3d__view__show: shows a part file to the people in the session. */
function showTool(here: SessionObjects["here"], locationOf: LocationOf) {
	return defineTool({
		name: "show",
		description:
			"Shows people a part file (STL, 3MF or STEP) in 3D beside the conversation, and keeps following it: save the " +
			"file again and they see the new part, so call this once per file, not per change. The file need not exist yet. " +
			"`path` is full, or relative to your working folder. `machine` is where the file is " +
			`(from ${THINGS}({ kind: "pi__environments__machine" })), the one you work on when left out. ` +
			`\`view\` is the 3D view to use (from ${THINGS} or an earlier answer); left out, your session's first one, made ` +
			"when there is none. A second view shows two parts side by side. Changed a part? Give the version before it as " +
			"`old`, a file on the same machine: a switch under the part then shows what was added and what was taken away. " +
			"It starts off, so tell people to turn it on. Both must be exported from the same origin and the same way round: " +
			"nothing is lined up. Keep a copy of the file before you write over it, and call this again with that copy; a call " +
			"without `old` takes the switch away. Answers `{ view, machine, path, old?, inFront, drawn, error?, note? }`: " +
			"`inFront` is whether the view is in front on a page that has this session open, and `drawn` whether such a page " +
			`read the file and drew the part, waiting up to ${DRAW_WAIT_MS / 1000} seconds. When it didn't, \`error\` has the ` +
			"reader's words, or `note` says why nobody could say and what to tell people. The old version isn't read until " +
			"its switch is on. People see the part, you don't: `drawn` says nothing of how it looks.",
		parameters: obj({ path: PathText, old: opt(PathText), machine: opt(MachineId), view: opt(ViewId) }),
		structuredOutputSchema: obj({
			view: ViewId,
			machine: MachineId,
			path: FilePath,
			old: opt(FilePath),
			inFront: bool(),
			drawn: bool(),
			error: opt(str()),
			note: opt(str()),
		}),
		replay: "safe",
		execute: async ({ path, old, machine, view }, api, context) => {
			const location = await locationOf(api.conversationId, context);
			const on = machine ?? location?.machine;
			if (on === undefined) throw invalid("args", "You work on no machine now: say which `machine`.");
			const now = partPath(path, location?.folder);
			const before = old === undefined ? undefined : partPath(old, location?.folder);
			if (before === now)
				throw invalid("args", `\`old\` is the new version itself, ${now}: give the copy you kept.`);
			const shown = { machine: on, path: now };
			const oldFile = before === undefined ? {} : { old: { machine: on, path: before } };
			return answered(
				await chord(async (ctx) => {
					const chosen = view ?? (await sessionView(here, ctx));
					await (await getThingWith(ViewKind, chosen, "write", ctx)).show({ ...shown, ...oldFile }, ctx);
					await (await ctx.get(Shows, {})).show({ thing: chosen }, ctx);
					const chatPages = await ctx.get(ChatPages, {});
					const pages = await chatPages.bringForward({ view: chosen, file: shown }, ctx);
					return { view: chosen, ...shown, ...(before === undefined ? {} : { old: before }), ...seen(pages) };
				}, context),
			);
		},
	});
}

const PathText = str({ min: 1, max: 4096 });

/** The full path of the part file an agent calls `path`, working in `folder`. */
function partPath(path: string, folder: string | undefined): Static<typeof FilePath> {
	const full = resolvedPath(folder ?? "", path);
	if (full === undefined) throw invalid("args", `${path} is no full path, and you have no working folder.`);
	if (partFormat(full) === undefined) throw invalid("args", `${full} is no STL, 3MF or STEP file.`);
	return full;
}

type Seen = { inFront: boolean; drawn: boolean; error?: string; note?: string };

/** Whether the view is in front on any page and the part drawn there, and what to tell people when nobody can say. */
function seen({ inFront, behind, silent, drawing }: OnPages): Seen {
	if (inFront > 0) {
		return drawing === undefined
			? { inFront: true, drawn: false, note: NOT_READ_YET }
			: { inFront: true, ...drawing };
	}
	const why = behind > 0 ? ONE_TAP_AWAY : silent > 0 ? NOT_BROUGHT : NO_PAGE;
	return { inFront: false, drawn: false, note: `${why} ${UNREAD}` };
}

const NOT_READ_YET =
	`The view is in front, but the file was not read yet within ${DRAW_WAIT_MS / 1000} seconds: a large file takes ` +
	"longer, and a page in a background browser tab, or whose machine can't be reached, doesn't read it. " +
	"Don't take the part as drawn.";
const UNREAD = "The file isn't read until the view shows, so nothing says whether it can be.";
const ONE_TAP_AWAY =
	"This session is open on a narrow screen, such as a phone, where what they were looking at stays. " +
	"Tell them the part is one tap away: the 3D view's tab at the top.";
const NOT_BROUGHT =
	"A page has this session open but didn't bring the 3D view to the front. " +
	"Tell them to press its tab, or to reload the page if it has none.";
const NO_PAGE =
	"No page with this session open answered, so the part is chosen but likely nobody sees it. " +
	"Tell them to open this session and press the 3D view's tab, or to open the view from the + if it has none.";

/** The session's first 3D view, made when it has none. */
async function sessionView(here: SessionObjects["here"], ctx: Ctx<PiRoamPrincipal>): Promise<ViewId> {
	const views = await ctx.get(ThingsList, { workspace: here.info.value.workspace, kind: ViewKind.name, from: "here" });
	const listed = await views.list.watch(ctx);
	await listed.stop();
	const first = listed.value.rows.find((row) => row.letIn && !row.hidden);
	const found = first === undefined ? undefined : idOf(ViewKind, first);
	return found ?? makeAsAgents(here, undefined, ViewKind, { name: "3D view", input: {} }, ctx);
}
