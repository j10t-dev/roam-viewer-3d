// A drawing on the page over a 3D view, with both plugins in a real Roam: what the agent reads of the parts under it.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until, withTicks } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeThing, makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { DESKTOP, type OpenedPage, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { ViewKind } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
/** Where `scripts/test.ts` puts it. */
const PAGE_DRAWING = fileURLToPath(new URL("../../page-drawing/", import.meta.url));
const PLATE = fileURLToPath(new URL("parts/two-bodies.3mf", import.meta.url));
const VIEW = "[data-viewer-3d] canvas";
const LAYER = "[data-page-drawing]";
const PICTURE = `${LAYER} canvas`;

describe("a drawing over a 3D view", () => {
	let roam: OpenedPage;
	before(async () => {
		roam = await openPage({ plugins: [ROOT, PAGE_DRAWING], as: owner, viewport: DESKTOP }, context);
	});
	after(() => roam?.close(context));

	it("GIVEN a plate with two bodies WHEN an arrow to one and a box around both are sent THEN the message names them", async () => {
		const { browser } = roam;
		const { session, view } = await roam.server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person", person: roam.as.person } as const;
			const args = { workspace: await things.pi({}, ctx), name: "Printing", input: { model: null }, by };
			const made = (await makeWorkspace(things, SessionWorkspace, args, ctx)).workspace;
			const shown = await makeThing(things, ViewKind, { workspace: made, name: "Plate", input: {}, by }, ctx);
			const device = await ctx.get(OneThing, { kind: ThisDevice.name });
			const machine = (await until(device.thing, (thing) => thing !== null, ctx)) as MachineId;
			const held = await ctx.get(ViewKind.contract, { workspace: made, thing: shown.thing });
			await withTicks(held, "write")?.show({ machine, path: PLATE }, ctx);
			return { session: made, view: shown.thing };
		}, context);
		await roam.open(`/at/w/${session}/t/${view}?from=pi.coding.app`);
		await browser.wait(`document.querySelector("[data-viewer-3d-state=Following]") !== null`);

		await browser.click("[data-page-drawing-button]");
		await browser.settled(PICTURE);
		const at = await placesOn(roam);
		await browser.click(`${LAYER} [role=group] button:nth-child(2)`);
		await drag(roam, at(0.1, 0.1), at(0.6, 0.5));
		await browser.click(`${LAYER} [role=group] button:nth-child(1)`);
		await drag(roam, at(0.02, 0.02), at(0.98, 0.98));
		await browser.wait(`document.querySelector("[data-page-drawing-send]:not([disabled])") !== null`);
		await browser.click("[data-page-drawing-send]");
		await browser.wait(`document.body.innerText.includes("Drawing sent to Printing")`);
		// The view has the page to itself; the message is in the chat.
		await roam.open(`/at/w/${session}?from=pi.coding.app`);
		await browser.wait(`document.querySelector("[data-transcript-user] [data-page-drawing-notes]") !== null`);

		const message = await browser.text("[data-transcript-user]");
		assert.match(
			message,
			/1\. An arrow from [^\n]*\n\s*Drawn there: "body1" \(body 2 of 2 in "two-bodies\.3mf"\), at X [\d.]+, Y [\d.]+, Z [\d.]+ in the file's millimetres, on a side that faces (up|front|left)\./,
		);
		assert.match(
			message,
			/2\. A box, [^\n]*\n\s*Drawn there, the most covered first: "body\d" [^;\n]*; "body\d" [^;\n]*\./,
		);
		assert.deepEqual(browser.errors.splice(0), []);
	});
});

type Spot = { readonly x: number; readonly y: number };

/** Where a place on the 3D view, as shares of its width and height, is on the page held still. */
async function placesOn({ browser }: OpenedPage): Promise<(across: number, down: number) => Spot> {
	const live = await browser.box(VIEW);
	const still = await browser.box(PICTURE);
	const scale = still.width / DESKTOP.width;
	return (across, down) => ({
		x: still.x + (live.x + across * live.width) * scale,
		y: still.y + (live.y + down * live.height) * scale,
	});
}

async function drag({ browser }: OpenedPage, from: Spot, to: Spot): Promise<void> {
	const send = (type: string, at: Spot): Promise<unknown> =>
		browser.call("Input.dispatchMouseEvent", { type, ...at, button: "left", buttons: 1, clickCount: 1 });
	await send("mousePressed", from);
	await send("mouseMoved", to);
	await send("mouseReleased", to);
}
