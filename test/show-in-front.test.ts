// Where the agent's `show` leaves a 3D view on the pages people have open: a real Roam, a scripted agent, and a document
// that covers the view.
import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	SIGN_IN_STORAGE,
	sessionOf,
	type ThingId,
	ThingsList,
	until,
	uuidv7,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	Browser,
	callAnswer,
	DESKTOP,
	ids,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	type Viewport,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { ViewKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MESSAGE_BOX = "[data-composer-field] [contenteditable]";

describe("where j10t__viewer_3d__view__show leaves the view", () => {
	let roam: OpenedPage;
	let page: Browser;
	before(async () => {
		roam = await openPage(
			{ plugins: [ROOT, TEST_MODEL_PROVIDER], leaveOut: ["onboarding"], as: owner, viewport: DESKTOP },
			context,
		);
		page = roam.browser;
	});
	after(() => roam?.close(context));
	afterEach(async () => {
		await page.leave();
		assert.deepEqual(page.errors.splice(0), []);
	});

	it("GIVEN a document over the view since a reload, and a person writing WHEN a part is shown THEN the view is in front and they write on", async () => {
		const chat = await newChat(roam, ["cover", "show"]);
		await openOn(page, roam, chat);
		await chat.next();
		await pressTab(page, "Notes");
		await page.reload();
		await page.settled(chat.notes);
		await page.click(MESSAGE_BOX);
		await page.call("Input.insertText", { text: "Half a " });

		const answer = await chat.next();

		await page.settled(chat.view);
		assert.deepEqual(answer, { inFront: true });
		await page.call("Input.insertText", { text: "sentence" });
		await page.wait(`document.querySelector(${JSON.stringify(MESSAGE_BOX)}).textContent === "Half a sentence"`);
	});

	it("GIVEN a phone at the chat WHEN a part is shown THEN the chat stays, the agent is told, and one tap shows the view", async () => {
		const chat = await newChat(roam, ["show"]);
		await openOn(page, roam, chat, PHONE);

		const { inFront, note } = await chat.next();

		assert.equal(inFront, false);
		assert.match(note ?? "", /one tap/);
		assert.equal(
			await page.evaluate(`document.querySelector(${JSON.stringify(MESSAGE_BOX)}).checkVisibility()`),
			true,
		);
		await pressTab(page, "Bracket");
		await page.settled(chat.view);
	});

	it("GIVEN two screens with a document over the view WHEN a part is shown THEN it is in front on both", async () => {
		const chat = await newChat(roam, ["cover", "show"]);
		await openOn(page, roam, chat);
		const other = await secondScreen(roam);
		try {
			await openOn(other, roam, chat);
			await chat.next();
			for (const screen of [page, other]) {
				await pressTab(screen, "Notes");
				await screen.settled(chat.notes);
			}

			assert.deepEqual(await chat.next(), { inFront: true });
			await page.settled(chat.view);
			await other.settled(chat.view);
		} finally {
			await other.close();
		}
	});

	it("GIVEN the session's own view in front WHEN a part is shown in the one of the place above THEN that one is in front", async () => {
		const above = await roam.server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: roam.as.person } as const;
			const made = { workspace: await things.pi({}, ctx), name: "Shared", input: {}, by };
			return (await makeThing(things, ViewKind, made, ctx)).thing;
		}, context);
		const chat = await newChat(roam, ["show", "showAbove"]);
		await openOn(page, roam, chat);
		await chat.next();
		await pressTab(page, "Bracket");
		await page.settled(chat.view);

		assert.deepEqual(await chat.next(), { inFront: true });
		await page.settled(selectorOf(above));
	});

	it("GIVEN a person who just went on to another session WHEN a part is shown THEN the agent is told that no page has it open", async () => {
		const chat = await newChat(roam, ["show"]);
		const elsewhere = await newChat(roam, ["show"]);
		await openOn(page, roam, chat);
		await page.evaluate(
			`history.pushState(null, "", ${JSON.stringify(elsewhere.path)}), dispatchEvent(new PopStateEvent("popstate"))`,
		);
		await page.wait(`document.querySelector('[data-coding-session="${chat.session}"]') === null`);
		await page.wait(`document.querySelector('[data-coding-session="${elsewhere.session}"]') !== null`);

		const { inFront, note } = await chat.next();

		assert.equal(inFront, false);
		assert.match(note ?? "", /^No page/);
	});

	it("GIVEN no page on the session WHEN a part is shown THEN the agent is told that nobody sees it", async () => {
		const chat = await newChat(roam, ["show"]);
		await page.open("about:blank");

		const { inFront, note } = await chat.next();

		assert.equal(inFront, false);
		assert.match(note ?? "", /^No page/);
	});
});

const BRACKET = fileURLToPath(new URL("parts/bracket.stl", import.meta.url));

/** What the agent does when it is spoken to. */
const SCRIPTS = {
	/** Opens the view, then the document, which covers it. */
	cover: `
const things = await tools.pi__things__workspace__things({});
for (const name of ["Bracket", "Notes"]) {
	await tools.pi__things__workspace__open({ thing: things.find((thing) => thing.name === name).thing });
}
return "{}";`,
	show: showing(""),
	/** Shows a part in the view of the place above, though the session has one of its own. */
	showAbove: showing(`
	view: (await tools.pi__things__workspace__things({ kind: "j10t__viewer_3d__view" })).find(({ from }) => from === "above").thing,`),
};

function showing(more: string): string {
	return `
const [machine] = await tools.pi__things__workspace__things({ kind: "pi__environments__machine" });
const { inFront, note } = await tools.j10t__viewer_3d__view__show({
	path: ${JSON.stringify(BRACKET)},
	machine: machine.thing,${more}
});
return JSON.stringify({ inFront, note });`;
}

type Chat = {
	readonly session: SessionId;
	readonly path: string;
	/** Where a page draws the 3D view and the document, as selectors. */
	readonly view: string;
	readonly notes: string;
	/** The agent takes its next step: what its script answered. */
	next(): Promise<{ readonly inFront?: boolean; readonly note?: string }>;
};

/** A session with a 3D view "Bracket" and a document "Notes", and an agent that takes `steps`, one each time. */
async function newChat(roam: OpenedPage, steps: readonly (keyof typeof SCRIPTS)[]): Promise<Chat> {
	const { server, as } = roam;
	const by = { kind: "person", person: as.person } as const;
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const script = steps.flatMap((step, at) => [callAnswer("codemode", { code: SCRIPTS[step] }), done(at)]);
	const provider = await testModelProvider(server, { workspace: pi, by: as, script }, context);
	const { session, view, notes } = await server.host.root(async (ctx) => {
		const things = await ctx.get(Things, {});
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const printing = { workspace: pi, name: "Printing", input: { model }, by };
		const session = sessionOf((await makeWorkspace(things, SessionWorkspace, printing, ctx)).workspace);
		const made = { workspace: session, input: {}, by };
		const view = await makeThing(things, ViewKind, { ...made, name: "Bracket" }, ctx);
		const notes = await makeThing(things, DocumentKind, { ...made, name: "Notes" }, ctx);
		return { session, view: view.thing, notes: notes.thing };
	}, context);
	let taken = 0;
	return {
		session,
		path: `/at/w/${session}?from=pi.coding.app`,
		view: selectorOf(view),
		notes: selectorOf(notes),
		next: async () => JSON.parse(await speak(roam, session, done(taken++))),
	};
}

function selectorOf(thing: ThingId): string {
	return `[data-coding-view="thing:${thing}"]`;
}

/** The agent's words once it took step `at`. */
function done(at: number): string {
	return `Step ${at + 1} is done.`;
}

type Entry = {
	readonly kind: string;
	readonly model?: readonly { readonly content: readonly { readonly text?: string }[] }[];
};

/** Writes to `session` as the page's person, and waits for the agent's words `answer`: what its script answered. */
async function speak({ server, as }: OpenedPage, session: SessionId, answer: string): Promise<string> {
	return (await server.client(as, context)).root(async (ctx) => {
		const agent = await agentOf(session, ctx);
		const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
		const conversation = await ctx.get(AgentConversation, { session, conversation: main });
		await withTicks(conversation, "send")!.submit(
			{ parts: ["Go on."], whenBusy: "followUp", requestId: uuidv7() },
			ctx,
		);
		const shown = await until(
			withTicks(conversation, "read")!.view,
			(now) => JSON.stringify(now ?? "").includes(answer),
			within(`the agent's "${answer}"`, ctx),
		);
		// Cast: the view is the transcript as the page gets it, whose entries the harness writes.
		const { entries } = shown as { readonly entries: readonly Entry[] };
		const result = entries.findLast(({ kind }) => kind === "pi.tool-result");
		const text = result?.model?.[0]?.content.map((part) => part.text ?? "").join("") ?? "";
		return text.split("Output:\n")[1] ?? text;
	}, context);
}

async function agentOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const { rows } = await until(things.list, (list) => list.rows.length > 0, within("the session's agent", ctx));
	return ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
}

async function openOn(
	screen: Browser,
	{ origin }: OpenedPage,
	chat: Chat,
	viewport: Viewport = DESKTOP,
): Promise<void> {
	await screen.size(viewport);
	await screen.open(`${origin}${chat.path}`);
	await screen.settled("[data-composer-field]");
}

/** The same person's other screen. */
async function secondScreen({ browser, origin }: OpenedPage): Promise<Browser> {
	const token = await browser.evaluate<string>(`localStorage.getItem(${JSON.stringify(SIGN_IN_STORAGE)})`);
	const other = await Browser.start();
	await other.open(`${origin}/_pi-roam/signed-in`);
	await other.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
	return other;
}

/** Presses the tab named `name`. A phone's tab says after its name that nobody has seen it yet. */
async function pressTab(screen: Browser, name: string): Promise<void> {
	const tab = `[...document.querySelectorAll("[role=tab]")].find((tab) => tab.textContent.split(",")[0].trim() === ${JSON.stringify(name)})`;
	await screen.wait(`${tab} !== undefined`);
	await screen.evaluate(`${tab}.setAttribute("data-test-press", ${JSON.stringify(name)})`);
	await screen.click(`[data-test-press=${JSON.stringify(name)}]`);
}
