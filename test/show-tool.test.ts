// The agent's one tool, with a scripted model in a real session: who is offered it, and what it does.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	sessionOf,
	type ThingId,
	until,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	type TestThings,
	testHarness,
	testServer,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { ViewKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const WORKING_FOLDER = fileURLToPath(new URL(".", import.meta.url)).slice(0, -1) as FolderPath;

describe("j10t__viewer_3d__view__show", () => {
	let server: TestServer;
	let agent: TestHarness;
	let machine: MachineId;
	let things: TestThings;
	beforeEach(async () => {
		server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
		machine = await server.host.root(async (ctx) => {
			const device = await ctx.get(OneThing, { kind: ThisDevice.name });
			return (await until(device.thing, (thing) => thing !== null, ctx)) as MachineId;
		}, context);
		agent = await testHarness(server, { plugins: [ROOT], location: { machine, folder: WORKING_FOLDER } }, context);
		things = await thingsStore(server.host, context);
	});
	afterEach(async () => {
		try {
			await agent?.close(context);
		} finally {
			await server?.close(context);
		}
	});

	/** What the agent's script `code` answers. */
	const run = async (code: string): Promise<string> => {
		agent.respond([
			fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxText("Done.")]),
		]);
		assert.equal((await agent.ask("Show the part.", context)).status, "done");
		return agent.results().at(-1)!.text;
	};

	/** Adds a 3D view to the place above the session, as a workspace for 3D work has one, and waits until it counts. */
	const addAbove = async (): Promise<ThingId> => {
		const by = { kind: "agent", session: sessionOf(agent.workspace) } as const;
		const view = await things.make(
			{ workspace: things.pi, kind: ViewKind.name, name: "For this workspace", input: {}, by },
			context,
		);
		await agent.held(view, () => true, context);
		return view;
	};
	/** The instructions the agent was given. */
	const toldAgent = (): string => [...agent.sections().values()].join("\n");
	const isOffered = async (): Promise<boolean> =>
		(await run(`return "offered:" + ("j10t__viewer_3d__view__show" in tools);`)).includes("offered:true");

	describe("who is offered it", () => {
		it("GIVEN a session with no 3D view in or above it WHEN its agent works THEN it is neither offered nor told of it", async () => {
			assert.equal(await isOffered(), false);
			assert.doesNotMatch(toldAgent(), /viewer_3d/);
		});

		it("GIVEN a 3D view above the session WHEN it is added and removed THEN the agent is offered the tool and loses it", async () => {
			const view = await addAbove();
			assert.equal(await isOffered(), true);
			assert.match(toldAgent(), /keep a copy of its file.*j10t__viewer_3d__view__show/);

			await things.remove({ workspace: things.pi, thing: view }, context);

			while (await isOffered()) await new Promise(setImmediate);
		});
	});

	describe("what it does below a 3D view", () => {
		beforeEach(async () => {
			await addAbove();
		});

		it("GIVEN a session without a view of its own WHEN two files are shown THEN it gets one, and shows the second", async () => {
			const answer =
				await run(`			const first = await tools.j10t__viewer_3d__view__show({ path: "/parts/old.stl" });
			const second = await tools.j10t__viewer_3d__view__show({ path: "/parts/new.step" });
			const views = await tools.pi__things__workspace__things({ kind: "j10t__viewer_3d__view" });
			const own = views.filter(({ from }) => from === "here").map(({ thing }) => thing);
			return JSON.stringify([own.length, own[0] === first.view, own[0] === second.view, second.path]);`);

			assert.match(answer, /\[1,true,true,"\/parts\/new\.step"\]/);
		});

		it("GIVEN a session that works in a folder WHEN a file is named from there THEN its full path is shown", async () => {
			const answer =
				await run(`			const { path, machine } = await tools.j10t__viewer_3d__view__show({ path: "out/bracket.3mf" });
			return JSON.stringify({ path, machine });`);

			assert.ok(answer.includes(JSON.stringify({ path: `${WORKING_FOLDER}/out/bracket.3mf`, machine })), answer);
		});

		it("GIVEN the file itself or no part as the old version WHEN it is shown THEN the agent is refused", async () => {
			const answer = await run(`
			const show = (old) => tools.j10t__viewer_3d__view__show({ path: "/parts/new.stl", old }).then(({ old }) => old, String);
			return JSON.stringify([await show("/parts/old.stl"), await show("/parts/new.stl"), await show("/parts/old.txt")]);`);

			assert.match(answer, /\["\/parts\/old\.stl",".*is the new version itself.*",".*no STL, 3MF or STEP.*"\]/);
		});

		it("GIVEN a file that is no part WHEN it is shown THEN the agent is refused and no empty view is left", async () => {
			const answer = await run(`
			const refusal = await tools.j10t__viewer_3d__view__show({ path: "/parts/notes.txt" }).catch(String);
			const views = await tools.pi__things__workspace__things({ kind: "j10t__viewer_3d__view" });
			return JSON.stringify([/no STL, 3MF or STEP/.test(refusal), views.filter(({ from }) => from === "here").length]);`);

			assert.match(answer, /\[true,0\]/);
		});
	});
});
