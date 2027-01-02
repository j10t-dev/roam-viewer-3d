import { BACKGROUND_CONTEXT, type Context, type WorkspaceId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { type PlainAccess, useErrorText, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import { useEffect, useRef, useState } from "react";
import type { FileOnMachine } from "./contract.ts";
import { FileUnavailable, type FollowedPart, followPart, NOT_LOOKED, PartFile } from "./followed-part.ts";
import { messages } from "./messages.ts";
import type { PartFormat } from "./part-format.ts";

/**
 * The part in `file`, followed while `watched`, read through Roam's Files as the person looking, from `workspace`, and
 * when the last check of the file began, 0 before the first one ended. Made for one file: another one takes another component.
 */
export function useFollowedPart(
	{ machine, path }: FileOnMachine,
	format: PartFormat,
	{ workspace, watched }: { readonly workspace: WorkspaceId; readonly watched: boolean },
): FollowedPart & { readonly checkedAt: number } {
	const hold = useHeld(Files, { workspace, machine }, []);
	const errorText = useErrorText();
	const { t } = useMessages(messages);
	const [followed, setFollowed] = useState({ ...NOT_LOOKED, checkedAt: 0 });
	const latest = useRef<FollowedPart>(NOT_LOOKED);
	const files = hold.kind === "ready" ? hold.held.plain : undefined;

	useEffect(() => {
		if (files === undefined || !watched) return;
		const following = Effect.runFork(
			followPart(format, latest.current, (next, checkedAt) => {
				latest.current = next;
				setFollowed({ ...next, checkedAt });
			}).pipe(Effect.provideService(PartFile, fileOn(files, path, errorText))),
		);
		return () => {
			Effect.runFork(Fiber.interrupt(following));
		};
	}, [files, watched, format, path, errorText]);

	switch (hold.kind) {
		case "loading":
		case "ready":
			return followed;
		case "unavailable":
			return { ...followed, state: { _tag: "Unavailable", reason: hold.why ?? t("noAccess") } };
		case "failed":
			return { ...followed, state: { _tag: "Unavailable", reason: hold.error } };
	}
}

/** File `path` read through `files`, its failures in the reader's words. */
function fileOn(
	files: PlainAccess<typeof Files>,
	path: string,
	errorText: (error: unknown) => string,
): PartFile["Service"] {
	const reach = <A>(call: (context: Context) => Promise<A>): Effect.Effect<A, FileUnavailable> =>
		Effect.tryPromise({
			try: (signal) => call(withAbortSignal(signal, BACKGROUND_CONTEXT)),
			catch: (error) => new FileUnavailable({ reason: errorText(error) }),
		});
	return PartFile.of({
		version: reach((context) => files.info({ path }, context)).pipe(
			Effect.map(({ size, modified }) => ({ size, modified })),
		),
		bytes: reach(async (context) => {
			const { url } = await files.download({ path, lasts: "once" }, context);
			const answer = await fetch(url, { signal: context.abortSignal ?? null });
			if (!answer.ok) throw new Error(`${answer.status} ${answer.statusText}`);
			return answer.arrayBuffer();
		}),
	});
}
