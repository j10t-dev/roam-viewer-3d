// An applied new version leaves nothing of the old one alive, while a view follows a part: its timer, its drawing and its
// graphics memory all have to let go. A full page, because only there is a plugin replaced under what shows it.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until, withTicks } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { hotSwapProbe, thingsStore } from "@earendil-works/pi-roam/v1/testing";
import { ViewKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
/** Where `scripts/test.ts` puts it. */
const PAGE_DRAWING = fileURLToPath(new URL("../../page-drawing/", import.meta.url));
const BRACKET = fileURLToPath(new URL("parts/bracket.stl", import.meta.url));

it(
	"GIVEN a view following a part WHEN the plugin is applied again and again THEN nothing of its old code stays",
	{ timeout: 900_000 },
	async () => {
		let viewPath = "";
		const report = await hotSwapProbe(
			{
				lane: "together",
				plugins: [ROOT, PAGE_DRAWING],
				targets: async (server, { pi, project, session, owner }, ctx) => {
					const things = await thingsStore(server.host, ctx);
					const view = await things.make(
						{
							workspace: session,
							kind: ViewKind.name,
							name: "Part",
							input: {},
							by: { kind: "person", person: owner },
						},
						ctx,
					);
					await server.host.root(async (root) => {
						const device = await root.get(OneThing, { kind: ThisDevice.name });
						const machine = (await until(device.thing, (thing) => thing !== null, root)) as MachineId;
						const held = await root.get(ViewKind.contract, { workspace: session, thing: view });
						await withTicks(held, "write")!.show({ machine, path: BRACKET }, root);
					}, ctx);
					viewPath = `/w/${pi}/${project}/${session}/t/${view}`;
					return [{ path: viewPath }];
				},
			},
			context,
		);

		assert.ok(
			report.toured.some((address) => address.includes(viewPath)),
			report.text,
		);
		assert.deepEqual([...report.retained, ...report.applyFailures], [], report.text);
	},
);
