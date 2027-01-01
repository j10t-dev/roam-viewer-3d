import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type KindServer, kindServer, refused, within } from "@earendil-works/pi-roam/v1/testing";
import { ViewKind } from "../contract.ts";
import { viewerPlugin } from "../plugin.ts";
import viewerServer from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PLANTER = { machine: "machine-1" as MachineId, path: "C:\\models\\Planter 269.3mf" };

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
			await ref.show!(PLANTER, ctx);

			await until(ref.shown!, ({ file }) => file?.path === PLANTER.path, within("the chosen file", ctx));
		});
	});

	it("GIVEN a view of a part WHEN a file that is no part is chosen THEN it is refused and the part stays", async () => {
		const { ann, view } = await annWith("participant");

		await k.holding(ann, k.pi, view, async (ref, ctx) => {
			await ref.show!(PLANTER, ctx);

			await refused(ref.show!({ ...PLANTER, path: "C:\\models\\notes.txt" }, ctx), "invalid", "notAPart");

			await until(ref.shown!, ({ file }) => file?.path === PLANTER.path, within("the part kept", ctx));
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
