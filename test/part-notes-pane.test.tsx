// Notes left on a part in a real session: what a click, a drag and a send do. The cuboid is 30 mm wide, 20 deep and 10
// high, and its middle is in the middle of the canvas, seen from the front left and above along (-0.55, -1, 0.62). A
// click there meets the top first: 8.06 steps of that direction from (15, 10, 5), at (10.6, 1.9, 10).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, withTicks } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { ComponentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { HostedView } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import type { ReactNode } from "react";
import { PartView, ViewKind } from "../contract.ts";
import { partPage } from "./part-page.ts";
import { partsFolder, saveCuboid, thisMachine } from "./part-view.node.ts";

const LONG = { timeout: 30_000 };
const ON_TOP = /Spot 1: X 10\.[4-8], Y (1\.[7-9]|2|2\.1), Z 10 mm\. The surface faces up \(0, 0, 1\)\./;

/** A page on a view of `path`; `show` has the view show a file, as an agent does. */
type NotesPage = ComponentPage & {
	readonly reopen: () => Promise<void>;
	readonly path: string;
	readonly show: (path: string, old?: string) => Promise<void>;
};

describe("notes on a part", () => {
	/** The owner's page on a view of a cuboid in a session of its own, filling the page as its pane does. */
	const openCuboid = async (): Promise<NotesPage> => {
		const page = await partPage({ as: "owner" });
		document.head.append(
			Object.assign(document.createElement("style"), {
				textContent:
					"html, body, #root { block-size: 100%; margin: 0 } #root { display: flex; flex-direction: column }",
			}),
		);
		const by = { kind: "person", person: page.person } as const;
		const session = await page.things.makeWorkspace({
			workspace: page.team,
			kind: SessionWorkspace.name,
			name: "Printing",
			input: { model: null, location: null },
			by,
		});
		const view = await page.things.make({ workspace: session, kind: ViewKind.name, name: "Part", input: {}, by });
		const path = `${await partsFolder()}/block.stl`;
		await saveCuboid(path, 10, 1);
		const machine = (await thisMachine()) as MachineId;
		const show = (other: string, old?: string): Promise<void> =>
			page.host.root(async (ctx) => {
				const ref = await ctx.get(ViewKind.contract, { workspace: session, thing: view });
				await withTicks(ref, "write")!.show(
					{ machine, path: other, ...(old === undefined ? {} : { old: { machine, path: old } }) },
					ctx,
				);
			}, context);
		await show(path);
		const pane = (key: string): ReactNode => (
			<HostedView
				key={key}
				onPiece={() => {}}
				piece={[]}
				target={{ kind: "thing", workspace: session, thing: view }}
				view={PartView}
			/>
		);
		page.render(pane("first"));
		await page.screen.findByText("30 × 20 × 10 mm", {}, LONG);
		await page.screen.findByText("Tap the part to leave a note.", {}, LONG);
		const reopen = async (): Promise<void> => {
			page.render(pane("again"));
			await page.screen.findByText("30 × 20 × 10 mm", {}, LONG);
		};
		return { ...page, reopen, path, show };
	};
	const canvas = (page: ComponentPage): Element => page.screen.getByRole("img", { name: /^block\.stl in 3D/ });
	/** Clicks the part a little right of its middle, clear of a dot there. */
	const clickBeside = async (page: ComponentPage): Promise<void> => {
		const { left, top, width, height } = canvas(page).getBoundingClientRect();
		await page.user.mouse.move({ x: left + width / 2 + 60, y: top + height / 2 });
		await page.user.mouse.down();
		await page.user.mouse.up();
	};
	const waiting = (page: ComponentPage): HTMLElement | null =>
		page.screen.queryByRole("button", { name: /not sent yet$/ });
	const words = (page: ComponentPage): HTMLElement | null => page.screen.queryByLabelText("Your note");

	it("GIVEN a part WHEN it is dragged, then clicked THEN only the click opens a note, and Take back removes it", async () => {
		const page = await openCuboid();

		const { left, top, width, height } = canvas(page).getBoundingClientRect();
		const middle = { x: left + width / 2, y: top + height / 2 };
		await page.user.mouse.move(middle);
		await page.user.mouse.down();
		await page.user.mouse.move({ x: middle.x + 40, y: middle.y + 10 });
		await page.user.mouse.up();
		await page.loaded();
		assert.equal(words(page) === null, true);

		await page.user.click(canvas(page));
		await page.screen.findByLabelText("Your note");
		await page.user.click(page.screen.getByRole("button", { name: "Take back" }));
		await waitFor(() => assert.equal(words(page) === null, true));
	});

	it("GIVEN two notes WHEN they are sent THEN one message has both with their spots and a picture, and none is left", async () => {
		const page = await openCuboid();
		await page.user.click(canvas(page));
		await page.user.type(await page.screen.findByLabelText("Your note"), "Too thin");
		await page.user.click(page.screen.getByRole("button", { name: "Keep" }));
		await clickBeside(page);
		await page.user.type(await page.screen.findByLabelText("Your note"), "Round this");

		const call = page.calls.hold(AgentConversation, "submit");
		await page.user.click(page.screen.getByRole("button", { name: "Send 2 notes" }));
		const [send] = (await call.made).args as [{ parts: [string, { type: string; label: string }] }];
		// The message is on its way with the words it has: more would be lost.
		await page.user.type(page.screen.getByLabelText("Your note"), " edge");
		assert.equal((words(page) as HTMLTextAreaElement).value, "Round this");
		call.release();

		assert.match(send.parts[0], /^1\. Too thin\n/);
		assert.match(send.parts[0], ON_TOP);
		assert.match(send.parts[0], /\n2\. Round this\nSpot 2: /);
		assert.deepEqual([send.parts[1].type, send.parts[1].label], ["pi.files.file", "block.stl spots 1 to 2.jpg"]);
		await page.screen.findByText("Tap the part to leave a note.", {}, LONG);
	});

	it("GIVEN a note being written WHEN Shift+Enter, then Enter is pressed THEN it has two lines and is kept, not sent", async () => {
		const page = await openCuboid();
		await page.user.click(canvas(page));
		await page.screen.findByLabelText("Your note");

		await page.user.keyboard("Too thin{Shift>}{Enter}{/Shift}Make it 3 mm{Enter}");

		await waitFor(() => assert.equal(words(page) === null, true));
		await page.screen.findByRole("button", { name: "Send note" });
		await page.user.click(page.screen.getByRole("button", { name: /Too thin/ }));
		const reopened = (await page.screen.findByLabelText("Your note")) as HTMLTextAreaElement;
		assert.equal(reopened.value, "Too thin\nMake it 3 mm");
	});

	it("GIVEN a written note and a blank one WHEN the view is opened again THEN only the written one is there", async () => {
		const page = await openCuboid();
		await page.user.click(canvas(page));
		await page.user.type(await page.screen.findByLabelText("Your note"), "Too thin");
		await page.user.click(page.screen.getByRole("button", { name: "Keep" }));
		await clickBeside(page);
		await page.screen.findByLabelText("Your note");

		await page.reopen();

		await waitFor(() => assert.equal(words(page) === null, true), LONG);
		await page.screen.findByRole("button", { name: "Send note" }, LONG);
		assert.deepEqual(
			page.screen.getAllByRole("listitem").map((row) => row.textContent),
			["1Too thin"],
		);
	});

	it("GIVEN unsent notes WHEN the agent shows another file THEN a line says where they wait, and a press brings them back", async () => {
		const page = await openCuboid();
		await page.show(page.path, page.path.replace("block.stl", "old.stl"));
		await page.screen.findByText("Show what changed since old.stl", {}, LONG);
		await page.user.click(canvas(page));
		await page.user.type(await page.screen.findByLabelText("Your note"), "Too thin");
		await page.user.click(page.screen.getByRole("button", { name: "Keep" }));
		await clickBeside(page);
		await page.user.type(await page.screen.findByLabelText("Your note"), "Round this");
		assert.equal(waiting(page) === null, true);

		const other = page.path.replace("block.stl", "gate.stl");
		await saveCuboid(other, 15, 2);
		await page.show(other);
		await page.screen.findByText("30 × 20 × 15 mm", {}, LONG);
		await page.user.click(
			await page.screen.findByRole("button", { name: "2 notes on block.stl not sent yet" }, LONG),
		);

		await page.screen.findByText("30 × 20 × 10 mm", {}, LONG);
		await page.screen.findByRole("button", { name: "Send 2 notes" }, LONG);
		page.screen.getByRole("button", { name: /Round this/ });
		page.screen.getByText("Show what changed since old.stl");
		assert.equal(waiting(page) === null, true);
	});

	it("GIVEN a note that was sent WHEN the agent shows another file THEN no line says that one waits", async () => {
		const page = await openCuboid();
		await page.user.click(canvas(page));
		await page.user.type(await page.screen.findByLabelText("Your note"), "Too thin");
		await page.user.click(page.screen.getByRole("button", { name: "Send note" }));
		await page.screen.findByText("Tap the part to leave a note.", {}, LONG);

		const other = page.path.replace("block.stl", "gate.stl");
		await saveCuboid(other, 15, 2);
		await page.show(other);
		await page.screen.findByText("30 × 20 × 15 mm", {}, LONG);
		await page.loaded();
		assert.equal(waiting(page) === null, true);
	});

	it("GIVEN a send that fails WHEN it is tried again THEN the note was kept and goes under the same id", async () => {
		const page = await openCuboid();
		await page.user.click(canvas(page));
		await page.user.type(await page.screen.findByLabelText("Your note"), "Too thin");
		const ids: unknown[] = [];
		for (const answer of ["refuse", "release"] as const) {
			const call = page.calls.hold(AgentConversation, "submit");
			await page.user.click(await page.screen.findByRole("button", { name: "Send note" }, LONG));
			ids.push((await call.made).args.map((send) => (send as { requestId: string }).requestId)[0]);
			if (answer === "release") call.release();
			else {
				call.refuse(new Error("the line dropped"));
				await page.screen.findByText(/the line dropped/, {}, LONG);
			}
		}

		await page.screen.findByText("Tap the part to leave a note.", {}, LONG);
		assert.equal(typeof ids[0], "string");
		assert.equal(ids[0], ids[1]);
	});
});
