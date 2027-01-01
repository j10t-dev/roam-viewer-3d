// Where the cursor goes back to once Roam has moved it along with a tab. In a page, for its focus and shadow roots.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { cursorNow, putCursorBack } from "../cursor.ts";

describe("putCursorBack", () => {
	let pane: HTMLElement;
	let message: HTMLTextAreaElement;
	beforeEach(async () => {
		await componentPage();
		document.body.innerHTML = `<textarea id="message"></textarea><input id="search">
			<div id="editor"></div><div id="pane" tabindex="-1"><div data-viewer-3d></div></div>`;
		pane = document.querySelector<HTMLElement>("#pane")!;
		message = document.querySelector<HTMLTextAreaElement>("#message")!;
	});

	it("GIVEN a person writing WHEN the cursor was moved to the view THEN it goes back to what they write in", () => {
		message.focus();
		const cursor = cursorNow();
		pane.focus();

		putCursorBack(cursor);

		assert.equal(document.activeElement?.id, "message");
	});

	it("GIVEN a person writing in Roam's own editor WHEN the cursor was moved to the view THEN it goes back into the editor", () => {
		const inside = document.querySelector("#editor")!.attachShadow({ mode: "open" });
		const text = inside.appendChild(document.createElement("textarea"));
		text.focus();
		const cursor = cursorNow();
		pane.focus();

		putCursorBack(cursor);

		assert.equal(inside.activeElement === text, true);
	});

	it("GIVEN a person who went on to another field WHEN the view comes to the front THEN their cursor stays there", () => {
		message.focus();
		const cursor = cursorNow();
		document.querySelector<HTMLElement>("#search")!.focus();

		putCursorBack(cursor);

		assert.equal(document.activeElement?.id, "search");
	});
});
