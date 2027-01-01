// The view for the session's agents: one tool that shows people a part file, and says whether they see it. It reads and
// writes no file itself.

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
import { ChatPages, type OnPages, serveChatPages } from "./chat-pages.ts";
import { ViewId, ViewKind } from "./contract.ts";
import { partFormat } from "./part-format.ts";
import { viewerPlugin } from "./plugin.ts";

const THINGS = agentTool(Workspace.name, "things");

export default defineFacet((host) => {
	serveChatPages(host);
	// The tool reads where the conversation works from the open harness, a registry only a host-lifetime object reads.
	contribute(host, viewerPlugin.id("agent"), (self) => {
		const harness = self.registry(SessionHarness);
		// Only where people added a 3D view: in their session, or in a workspace above it.
		thingHarness(self, ViewKind, (views) => (views.length > 0 ? {} : { kindTools: "withheld" }));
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
			"when there is none. A second view shows two parts side by side. Answers `{ view, machine, path, " +
			"inFront, note? }`: `inFront` is whether the view is in front on a page that has this session open, and `note` " +
			"says what to tell people when it isn't. They see the part, you don't: nothing here says whether the file could be read.",
		parameters: obj({ path: str({ min: 1, max: 4096 }), machine: opt(MachineId), view: opt(ViewId) }),
		structuredOutputSchema: obj({
			view: ViewId,
			machine: MachineId,
			path: FilePath,
			inFront: bool(),
			note: opt(str()),
		}),
		replay: "safe",
		execute: async ({ path, machine, view }, api, context) => {
			const location = await locationOf(api.conversationId, context);
			const file = { machine: machine ?? location?.machine, path: resolvedPath(location?.folder ?? "", path) };
			if (file.machine === undefined) throw invalid("args", "You work on no machine now: say which `machine`.");
			if (file.path === undefined) throw invalid("args", `${path} is no full path, and you have no working folder.`);
			if (partFormat(file.path) === undefined) throw invalid("args", `${file.path} is no STL, 3MF or STEP file.`);
			const shown = { machine: file.machine, path: file.path };
			return answered(
				await chord(async (ctx) => {
					const chosen = view ?? (await sessionView(here, ctx));
					await (await getThingWith(ViewKind, chosen, "write", ctx)).show(shown, ctx);
					await (await ctx.get(Shows, {})).show({ thing: chosen }, ctx);
					const pages = await (await ctx.get(ChatPages, {})).bringForward({ view: chosen }, ctx);
					return { view: chosen, ...shown, ...seen(pages) };
				}, context),
			);
		},
	});
}

/** Whether the view is in front on any page, and what to tell people when it isn't. */
function seen({ inFront, behind, silent }: OnPages): { inFront: boolean; note?: string } {
	if (inFront > 0) return { inFront: true };
	if (behind > 0) return { inFront: false, note: ONE_TAP_AWAY };
	return { inFront: false, note: silent > 0 ? NOT_BROUGHT : NO_PAGE };
}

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
