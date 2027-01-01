// The agent's one tool, with a scripted model in a real session.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type FolderPath, until } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const WORKING_FOLDER = fileURLToPath(new URL(".", import.meta.url)).slice(0, -1) as FolderPath;

describe("j10t__viewer_3d__view__show", () => {
	let server: TestServer;
	let agent: TestHarness;
	let machine: MachineId;
	beforeEach(async () => {
		server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
		machine = await server.host.root(async (ctx) => {
			const device = await ctx.get(OneThing, { kind: ThisDevice.name });
			return (await until(device.thing, (thing) => thing !== null, ctx)) as MachineId;
		}, context);
		agent = await testHarness(server, { plugins: [ROOT], location: { machine, folder: WORKING_FOLDER } }, context);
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

	it("GIVEN a session without a 3D view WHEN two files are shown THEN one view is made, and shows the second", async () => {
		const answer =
			await run(`			const first = await tools.j10t__viewer_3d__view__show({ path: "/parts/old.stl" });
			const second = await tools.j10t__viewer_3d__view__show({ path: "/parts/new.step" });
			const views = await tools.pi__things__workspace__things({ kind: "j10t__viewer_3d__view" });
			return JSON.stringify([first.view === second.view, views.map(({ name }) => name), second.path]);`);

		assert.match(answer, /\[true,\["3D view"\],"\/parts\/new\.step"\]/);
	});

	it("GIVEN a session that works in a folder WHEN a file is named from there THEN its full path is shown", async () => {
		const answer =
			await run(`			const { path, machine } = await tools.j10t__viewer_3d__view__show({ path: "out/bracket.3mf" });
			return JSON.stringify({ path, machine });`);

		assert.ok(answer.includes(JSON.stringify({ path: `${WORKING_FOLDER}/out/bracket.3mf`, machine })), answer);
	});

	it("GIVEN a file that is no part WHEN it is shown THEN the agent is refused and no empty view is left", async () => {
		const answer = await run(`
			const refusal = await tools.j10t__viewer_3d__view__show({ path: "/parts/notes.txt" }).catch(String);
			const views = await tools.pi__things__workspace__things({ kind: "j10t__viewer_3d__view" });
			return JSON.stringify([/no STL, 3MF or STEP/.test(refusal), views.length]);`);

		assert.match(answer, /\[true,0\]/);
	});
});
