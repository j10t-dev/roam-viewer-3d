import { type Context, sessionOf, uuidv7, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { defineMentionType, type MentionPart, mentionPart } from "@earendil-works/pi-roam/v1/mentions";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { type PlainAccess, useAction, useHeld, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useEffect, useMemo, useState } from "react";
import { FileOnMachine } from "./contract.ts";
import {
	type NotedPart,
	notesMessage,
	type PartNote,
	pictureNames,
	withOpened,
	withTap,
	written,
} from "./part-notes.ts";
import { NotedFilesSlot, UnsentSlot, unsentPart, withNoted } from "./unsent-notes.ts";
import type { Tap } from "./viewport.ts";

/** Pi Roam's mention of a file, by its documented name: how an attached picture travels in a message. */
const FileMention = defineMentionType("pi.files.file", FileOnMachine);

/** The notes a person is leaving on a part, and what they can do with them. */
export type PartNotes = {
	readonly notes: readonly PartNote[];
	/** The one being written, by its place. */
	readonly writing: number | undefined;
	readonly sending: boolean;
	/** Why the last send failed, in the reader's words. */
	readonly error: string | undefined;
	tap(tap: Tap, saved: number): void;
	write(text: string): void;
	open(note: number): void;
	/** Closes the note being written. One without words goes. */
	keep(): void;
	/** Removes the note being written. */
	takeBack(): void;
	/** Sends every note to the session's agent as the person's own message, with `picturesOf` them. */
	send(part: NotedPart, picturesOf: (notes: readonly PartNote[]) => Promise<Blob[]>): Promise<void>;
};

/**
 * Notes on `file`, shown with its `old` version if it has one, as view `view` in `workspace` shows it. `undefined` where nothing can be sent: outside a session, or
 * for a person who may not send to its agent.
 */
export function usePartNotes(
	view: string,
	{ file, old }: { readonly file: FileOnMachine; readonly old: FileOnMachine | undefined },
	workspace: WorkspaceId,
): PartNotes | undefined {
	const session = sessionOf(workspace);
	const works = useConversationLocation(session, undefined);
	const conversation = works.kind === "ready" ? { session, conversation: works.key } : undefined;
	const agent = useHeld(AgentConversation, conversation, []);
	const files = useHeld(Files, { workspace, machine: file.machine }, []);
	const [unsent, setUnsent] = usePageSlot(UnsentSlot, unsentPart(view, file));
	const [, setNoted] = usePageSlot(NotedFilesSlot, view);
	const hasNotes = unsent !== null;
	// Here, not where a note is made: notes an earlier version of this plugin left are listed once their file shows.
	useEffect(() => {
		if (hasNotes) setNoted((noted) => withNoted(noted, { file, ...(old === undefined ? {} : { old }) }));
	}, [hasNotes, file, old, setNoted]);
	const [writing, setWriting] = useState<number>();
	const action = useAction();
	// A note still without words is there only while it is being written: a reload may have left one.
	const notes = useMemo(() => {
		const kept = unsent?.notes ?? [];
		return writing === undefined ? written(kept) : kept;
	}, [unsent, writing]);
	const send = agent.kind === "ready" ? agent.held.can.send : undefined;
	if (send === undefined) return undefined;

	// Changed notes are another message, so they get an id of their own.
	const change = (next: readonly PartNote[], nowWriting: number | undefined): void => {
		setUnsent(next.length === 0 ? null : { requestId: uuidv7(), notes: [...next] });
		setWriting(nowWriting);
	};
	const open = (note: number): void => {
		const next = withOpened(notes, note);
		if (next.notes.length === notes.length) setWriting(next.writing);
		else change(next.notes, next.writing);
	};
	return {
		notes,
		writing,
		sending: action.pending,
		error: action.error,
		tap(tap, saved) {
			if (action.pending) return;
			if ("note" in tap) return open(tap.note);
			const next = withTap(notes, writing, { spot: tap.spot, saved, text: "" });
			change(next.notes, next.writing);
		},
		write(text) {
			if (action.pending) return;
			const note = writing === undefined ? undefined : notes[writing];
			if (note !== undefined && writing !== undefined) change(notes.with(writing, { ...note, text }), writing);
		},
		open,
		keep: () => setWriting(undefined),
		takeBack: () => change(writing === undefined ? notes : notes.toSpliced(writing, 1), undefined),
		async send(part, picturesOf) {
			if (unsent === null) return;
			const sent = written(unsent.notes);
			const result = await action.run(async (context) => {
				if (files.kind !== "ready") throw new Error(NOT_ATTACHED);
				const pictures = await picturesOf(sent);
				const attached = await attach(
					pictures,
					{ files: files.held.plain, file, names: pictureNames(file.path, sent.length) },
					context,
				);
				await send.submit(
					{
						parts: [`${notesMessage(sent, part)}\n\n`, ...attached],
						whenBusy: "followUp",
						requestId: unsent.requestId,
					},
					context,
				);
			});
			if (result.kind !== "done") return;
			// Opened a second time, the file may have other notes by now.
			setUnsent((now) => (now?.requestId === unsent.requestId ? null : now));
			setWriting(undefined);
		},
	};
}

const NOT_ATTACHED = "The picture couldn’t be attached. Your notes are still here.";

/** Puts `pictures`, under `names`, where Pi Roam keeps what people attach, on the machine of `file`. */
async function attach(
	pictures: readonly Blob[],
	{
		files,
		file,
		names,
	}: { readonly files: PlainAccess<typeof Files>; readonly file: FileOnMachine; readonly names: readonly string[] },
	context: Context,
): Promise<MentionPart[]> {
	const attached: MentionPart[] = [];
	for (const [index, name] of names.entries()) {
		const picture = pictures[index];
		if (picture === undefined) throw new Error(NOT_ATTACHED);
		const { url, path } = await files.attach({ name }, context);
		const answer = await fetch(url, { method: "PUT", body: picture, signal: context.abortSignal ?? null }).catch(
			() => undefined,
		);
		if (answer?.ok !== true) throw new Error(NOT_ATTACHED);
		attached.push(mentionPart(FileMention, { machine: file.machine, path }, name));
	}
	return attached;
}
