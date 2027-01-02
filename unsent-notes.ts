// The notes not sent yet, and the files they are on. Kept in the browser, so that neither a reload nor another file in
// the same view loses what a person wrote.

import { arr, nullable, obj, opt, type Static } from "@earendil-works/pi-roam/v1";
import { FileOnMachine } from "./contract.ts";
import { UnsentNotes } from "./part-notes.ts";
import { viewerWeb } from "./web-plugin.ts";

/** Notes not sent yet, by view and file (`unsentPart`). */
export const UnsentSlot = viewerWeb.pageSlot<UnsentNotes | null>("unsent-notes", {
	initial: null,
	stored: { version: 1, schema: nullable(UnsentNotes), evict: "last" },
});

/** The part of `UnsentSlot` for the notes on `file` in `view`. */
export function unsentPart(view: string, file: FileOnMachine): string {
	return `${view} ${file.machine} ${file.path}`;
}

/** A file as a view showed it: with the version before it, if it was given one. */
const ShownFile = obj({ file: FileOnMachine, old: opt(FileOnMachine) });
export type ShownFile = Static<typeof ShownFile>;

/** The files of a view that notes were left on, by view. One whose notes are all sent may still be among them. */
export const NotedFilesSlot = viewerWeb.pageSlot<ShownFile[]>("noted-files", {
	initial: [],
	stored: { version: 1, schema: arr(ShownFile), evict: "last" },
});

/** `noted` with `shown` last, in place of what it had of that file. */
export function withNoted(noted: readonly ShownFile[], shown: ShownFile): ShownFile[] {
	return [...noted.filter(({ file }) => !isSameFile(file, shown.file)), shown];
}

export function isSameFile(one: FileOnMachine, other: FileOnMachine): boolean {
	return one.machine === other.machine && one.path === other.path;
}
