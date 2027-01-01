// What the pane's tests do on the machine: save part files, and say which machine it is.

import { copyFile, mkdtemp, realpath, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { caseServer } from "@earendil-works/pi-roam/v1/testing";
import { cuboidStl } from "./followed-part.fixtures.ts";

/** The id of the machine the test server runs on. */
export async function thisMachine(): Promise<string> {
	return caseServer().host.root(async (ctx) => {
		const device = await ctx.get(OneThing, { kind: ThisDevice.name });
		return (await until(device.thing, (thing) => thing !== null, ctx)) as string;
	}, context);
}

/** A new folder holding `bracket.step` and `notes.txt`. */
export async function partsFolder(): Promise<string> {
	const folder = await realpath(await mkdtemp(join(tmpdir(), "viewer-3d-")));
	await copyFile(new URL("parts/bracket.step", import.meta.url), join(folder, "bracket.step"));
	await writeFile(join(folder, "notes.txt"), "not a part");
	return folder;
}

/** Saves a cuboid `height` mm high as `path`, last changed at `minute` past noon on 30 December 2026. */
export async function saveCuboid(path: string, height: number, minute: number): Promise<void> {
	await writeFile(path, new Uint8Array(cuboidStl(30, 20, height)));
	const saved = new Date(2026, 11, 30, 12, minute);
	await utimes(path, saved, saved);
}

/** Removes `path`, a file or a folder. */
export async function remove(path: string): Promise<void> {
	await rm(path, { recursive: true });
}
