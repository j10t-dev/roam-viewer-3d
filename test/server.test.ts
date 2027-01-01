import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, defineFacet, obj, opt, until, withTicks } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { type KindServer, kindServer, refused, within } from "@earendil-works/pi-roam/v1/testing";
import { FileOnMachine, ViewKind, ViewKindV1 } from "../contract.ts";
import { viewerPlugin } from "../plugin.ts";
import viewerServer from "../server.ts";

/** The view as version 0.3.2 served and stored it. */
const viewerServerV1 = defineFacet((host) => {
	const ShownV1 = viewerPlugin.thingValue(ViewKind, "shown", {
		version: 1,
		schema: obj({ file: opt(FileOnMachine) }),
		empty: {},
	});
	thingServer(host, ViewKindV1, {
		values: [ShownV1],
		implement: ({ thing, self }) => {
			const shown = ShownV1.at(self, thing);
			return {
				shown: () => shown.value,
				show: async (file, ctx) => {
					await shown.update(() => ({ file }), ctx);
					return null;
				},
			};
		},
	});
});

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const BRACKET = { machine: "machine-1" as MachineId, path: "C:\\models\\Bracket 12.3mf" };

describe("a 3D view", () => {
	let k: KindServer<typeof ViewKind>;
	beforeEach(async () => {
		k = await kindServer({ name: viewerPlugin.name, root: ROOT, server: viewerServer }, ViewKind, context);
	});
	afterEach(() => k.close());

	/** Ann, with `role` on a new view. */
	const annWith = async (role: "viewer" | "participant") => {
		const ann = await k.person("Ann");
		const view = await k.thingIn(k.pi);
		await k.role(k.pi, view, { kind: "person", person: ann.person }, role);
		return { ann, view };
	};

	it("GIVEN a Participant WHEN they choose a 3MF on a Windows machine THEN the view shows that file", async () => {
		const { ann, view } = await annWith("participant");

		await k.holding(ann, k.pi, view, async (ref, ctx) => {
			await ref.show!(BRACKET, ctx);

			await until(ref.shown!, ({ file }) => file?.path === BRACKET.path, within("the chosen file", ctx));
		});
	});

	it("GIVEN a part shown with its old version WHEN the next is shown without one THEN the old version is gone too", async () => {
		const { ann, view } = await annWith("participant");
		const old = { machine: BRACKET.machine, path: "C:\\models\\Bracket 11.3mf" };

		await k.holding(ann, k.pi, view, async (ref, ctx) => {
			await ref.show!({ ...BRACKET, old }, ctx);
			await until(ref.shown!, (shown) => shown.old?.path === old.path, within("the old version", ctx));

			await ref.show!(BRACKET, ctx);
			await until(ref.shown!, (shown) => shown.old === undefined, within("no old version", ctx));
		});
	});

	it("GIVEN a view of a part WHEN a file that is no part is chosen THEN it is refused and the part stays", async () => {
		const { ann, view } = await annWith("participant");

		await k.holding(ann, k.pi, view, async (ref, ctx) => {
			await ref.show!(BRACKET, ctx);

			await refused(ref.show!({ ...BRACKET, path: "C:\\models\\notes.txt" }, ctx), "invalid", "notAPart");

			await until(ref.shown!, ({ file }) => file?.path === BRACKET.path, within("the part kept", ctx));
		});
	});

	it("GIVEN a Viewer WHEN they open the view THEN they see which file it shows and can't choose another", async () => {
		const { ann, view } = await annWith("viewer");

		await k.holding(ann, k.pi, view, async (ref, ctx) => {
			await until(ref.shown!, ({ file }) => file === undefined, within("the empty view", ctx));
			assert.equal(ref.show, undefined);
		});
	});
});

it("GIVEN a view that showed a part before old versions existed WHEN this version takes over THEN it still shows that part", async () => {
	const v1 = await kindServer({ name: viewerPlugin.name, root: ROOT, server: viewerServerV1 }, ViewKindV1, context);
	try {
		const ann = await v1.person("Ann");
		const view = await v1.thingIn(v1.pi);
		await v1.holding(ann, v1.pi, view, async (ref, ctx) => void (await ref.show!(BRACKET, ctx)));

		await v1.world.reload(viewerPlugin.name, context, viewerServer);

		await v1.host.root(
			async (ctx) => {
				const ref = await ctx.get(ViewKind.contract, { workspace: v1.pi, thing: view });
				const { shown } = withTicks(ref, "read")!;
				await until(
					shown,
					({ file, old }) => file?.path === BRACKET.path && old === undefined,
					within("the part", ctx),
				);
			},
			context,
			{ principal: ann },
		);
	} finally {
		await v1.close();
	}
});
