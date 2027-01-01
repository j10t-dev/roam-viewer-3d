// The STEP reader in the whole app: only there does the page have Roam's real rules for scripts, which forbid what the
// reader's library does when it starts.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { DESKTOP, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { STEP_READER_PATH } from "../step-reader-path.ts";
import { partBytes } from "./parts.node.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

it("GIVEN a page that forbids running text as code WHEN a STEP file is read THEN its one solid comes back", async (t) => {
	const page = await openPage({ plugins: [ROOT], as: owner, viewport: DESKTOP }, context);
	t.after(() => page.close(context));
	await page.open("/");

	const runsText = await page.browser.evaluate(
		// From a timer, as the page's own code runs: what DevTools evaluates directly is let past the rule.
		`new Promise((resolve) => setTimeout(() => {
			try { resolve(new Function("return true")()); } catch { resolve(false); }
		}))`,
	);
	const solids = await page.browser.evaluate(`new Promise((resolve, reject) => {
		const bytes = Uint8Array.from(atob("${await partBytes("bracket.step")}"), (c) => c.charCodeAt(0));
		const worker = new Worker("${STEP_READER_PATH}/worker.js");
		worker.onmessage = ({ data }) => resolve(data.refused ?? data.notLoaded ?? data.solids.length);
		worker.onerror = (event) => reject(new Error(event.message || "the worker did not start"));
		worker.postMessage(bytes.buffer);
	})`);

	assert.deepEqual({ runsText, solids }, { runsText: false, solids: 1 });
});
