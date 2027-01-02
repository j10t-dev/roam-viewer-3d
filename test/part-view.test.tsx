// The pane on a real machine: its files are saved, changed and removed while it shows them.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, withTicks } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ComponentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { PartView, ViewKind } from "../contract.ts";
import { partPage } from "./part-page.ts";
import { partsFolder, remove, saveCuboid, thisMachine } from "./part-view.node.ts";

const LONG = { timeout: 30_000 };

describe("the 3D view", () => {
	/** The owner's page on a new view of `path`. */
	const open = async (path: string, machine?: string, oldPath?: string): Promise<ComponentPage> => {
		const page = await partPage({ as: "owner" });
		const view = await page.make(ViewKind);
		const file = { machine: (machine ?? (await thisMachine())) as MachineId, path };
		await page.host.root(async (ctx) => {
			const ref = await ctx.get(ViewKind.contract, { workspace: page.team, thing: view });
			const old = oldPath === undefined ? {} : { old: { ...file, path: oldPath } };
			await withTicks(ref, "write")!.show({ ...file, ...old }, ctx);
		}, context);
		page.show(view, PartView);
		return page;
	};

	it("GIVEN a part showing WHEN its file is saved again THEN the pane says that it reads a newer version, shows the new size, and that it was just updated", async () => {
		const folder = await partsFolder();
		await saveCuboid(`${folder}/block.stl`, 10, 1);
		const page = await open(`${folder}/block.stl`);
		await page.screen.findByText("30 × 20 × 10 mm", {}, LONG);
		await page.screen.findByText(/^Following · saved .*30.*12:01/);

		await saveCuboid(`${folder}/block.stl`, 15, 2);

		await page.screen.findByText("Reading a newer version… Showing the last version.", {}, LONG);
		page.screen.getByText("30 × 20 × 10 mm");
		await page.screen.findByText("30 × 20 × 15 mm", {}, LONG);
		await page.screen.findByText("Updated just now");
		await page.screen.findByText(/^Following · saved .*30.*12:02/, {}, LONG);
	});

	it("GIVEN a part shown with its old version WHEN the switch is turned on and off THEN what the colours mean shows, and goes", async () => {
		const folder = await partsFolder();
		await saveCuboid(`${folder}/new.stl`, 15, 2);
		await saveCuboid(`${folder}/old.stl`, 10, 1);
		const page = await open(`${folder}/new.stl`, undefined, `${folder}/old.stl`);
		const compare = await page.screen.findByRole("switch", { name: "Show what changed since old.stl" }, LONG);
		assert.equal(page.screen.queryByText("Taken away") === null, true);

		await page.user.click(compare);
		await page.screen.findByText("Taken away", {}, LONG);
		page.screen.getByText("Added");
		page.screen.getByText("30 × 20 × 15 mm");

		await page.user.click(compare);
		await waitFor(() => assert.equal(page.screen.queryByText("Taken away") === null, true));
	});

	it("GIVEN an old version that is gone WHEN the switch is turned on THEN the pane says so, and the part stays", async () => {
		const folder = await partsFolder();
		await saveCuboid(`${folder}/new.stl`, 15, 2);
		const page = await open(`${folder}/new.stl`, undefined, `${folder}/old.stl`);

		await page.user.click(await page.screen.findByRole("switch", { name: /old\.stl/ }, LONG));

		await page.screen.findByText(/^Old version: .*Trying again\.$/, {}, LONG);
		page.screen.getByText("30 × 20 × 15 mm");
	});

	it("GIVEN a part showing WHEN its file goes away THEN the last version stays, and the pane says so", async () => {
		const folder = await partsFolder();
		await saveCuboid(`${folder}/block.stl`, 10, 1);
		const page = await open(`${folder}/block.stl`);
		await page.screen.findByText("30 × 20 × 10 mm", {}, LONG);

		await remove(`${folder}/block.stl`);

		await page.screen.findByText(/Trying again\. Showing the last version\.$/, {}, LONG);
		page.screen.getByText("30 × 20 × 10 mm");
	});

	it("GIVEN a file that is not written yet WHEN it appears THEN its part shows", async () => {
		const folder = await partsFolder();
		const page = await open(`${folder}/soon.stl`);
		await page.screen.findByText(/Trying again\.$/, {}, LONG);

		await saveCuboid(`${folder}/soon.stl`, 10, 1);

		await page.screen.findByText("30 × 20 × 10 mm", {}, LONG);
	});

	it("GIVEN a view of a part WHEN a person chooses a file beside it THEN that part shows instead", async () => {
		const folder = await partsFolder();
		await saveCuboid(`${folder}/block.stl`, 10, 1);
		const page = await open(`${folder}/block.stl`);
		await page.screen.findByText("30 × 20 × 10 mm", {}, LONG);

		await page.user.click(page.screen.getByRole("button", { name: "Choose file…" }));
		await page.user.click(await page.screen.findByText("notes.txt", {}, LONG));
		await page.screen.findByText("A 3D view opens STL, 3MF and STEP files.");
		await page.user.click(page.screen.getByText("bracket.step"));

		await waitFor(() => page.screen.getByRole("img", { name: /^bracket\.step in 3D/ }), LONG);
		assert.equal(page.screen.queryByText("notes.txt") === null, true);
	});

	it("GIVEN a file on a machine that was removed WHEN a person chooses another THEN the machine left is offered", async () => {
		const page = await open("C:\\models\\block.stl", "removed-machine");

		await page.user.click(await page.screen.findByRole("button", { name: "Choose file…" }, LONG));

		await page.screen.findByPlaceholderText("Filter", {}, LONG);
	});

	it("GIVEN a file whose folder is gone WHEN a person chooses another THEN they can look for it from the home folder", async () => {
		const folder = await partsFolder();
		await remove(folder);
		const page = await open(`${folder}/block.stl`);

		await page.user.click(await page.screen.findByRole("button", { name: "Choose file…" }, LONG));

		await page.screen.findByPlaceholderText("Filter", {}, LONG);
	});

	it("GIVEN a Viewer WHEN they open an empty view THEN they are told so and offered no choice", async () => {
		const page = await partPage({ as: "viewer" });
		page.show(await page.make(ViewKind), PartView);

		await page.screen.findByText(/^No file chosen yet/);

		await page.loaded();
		assert.equal(page.screen.queryByRole("button", { name: "Choose file…" }) === null, true);
	});
});
