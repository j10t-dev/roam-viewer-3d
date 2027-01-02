// A part that follows its file: what a 3D view shows, worked out anew at each check of the file.

import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { type Part, readPart, type StepReaderMissing } from "./part.ts";
import type { PartFormat } from "./part-format.ts";

/** The largest file a 3D view opens, in bytes. */
export const LARGEST_FILE = 100_000_000;

/** How long to wait between two checks. */
const BETWEEN_CHECKS = "2 seconds";

/** What a pane shows: how the file stands, and the last version of the part that could be read. */
export type FollowedPart = {
	readonly state: PartState;
	readonly part: Option.Option<SavedPart>;
	/** The file at the last check, unless it couldn't be reached. */
	readonly seen: Option.Option<FileVersion>;
	/** The version last read, and how that went, so the same version is never read twice. */
	readonly read: Option.Option<{ readonly version: FileVersion; readonly outcome: ReadOutcome }>;
};

/** A part with when the version it was read from was saved. */
export type SavedPart = Part & { readonly saved: number };

/** How the file stands. */
export type PartState =
	| { readonly _tag: "Opening" }
	| ReadOutcome
	| { readonly _tag: "Unavailable"; readonly reason: string };

type ReadOutcome =
	| { readonly _tag: "Following"; readonly saved: number }
	| { readonly _tag: "TooLarge"; readonly size: number }
	| { readonly _tag: "Unreadable"; readonly reason: string };

/** A version of the file: two with the same size and time are the same. `modified` is in milliseconds since 1970. */
export type FileVersion = { readonly size: number; readonly modified: number };

/** The file, or its machine, can't be reached now. `reason` is in the reader's words. */
export class FileUnavailable extends Schema.TaggedError<FileUnavailable>()("FileUnavailable", {
	reason: Schema.String,
}) {}

/** The followed file on its machine. */
export class PartFile extends Context.Service<
	PartFile,
	{
		readonly version: Effect.Effect<FileVersion, FileUnavailable>;
		readonly bytes: Effect.Effect<ArrayBuffer, FileUnavailable>;
	}
>()("j10t.viewer-3d/PartFile") {}

/** A part whose file was not looked at yet. */
export const NOT_LOOKED: FollowedPart = {
	state: { _tag: "Opening" },
	part: Option.none(),
	seen: Option.none(),
	read: Option.none(),
};

/**
 * Checks the file again and again from `start`, telling what to show after each check and when that check began, which
 * is no later than anything it saw. Runs until interrupted.
 */
export const followPart = Effect.fnUntraced(function* (
	format: PartFormat,
	start: FollowedPart,
	tell: (followed: FollowedPart, checkedAt: number) => void,
): Effect.fn.Return<never, never, PartFile> {
	let followed = start;
	while (true) {
		const checkedAt = yield* Clock.currentTimeMillis;
		followed = yield* checkPart(format, followed);
		tell(followed, checkedAt);
		yield* Effect.sleep(BETWEEN_CHECKS);
	}
});

/**
 * Checks the file once. The first version seen is read at once. A later one is read when two checks in a row find it,
 * because a program may still be writing it, and counts only if it stays the same until it was read.
 */
export const checkPart = Effect.fnUntraced(function* (
	format: PartFormat,
	before: FollowedPart,
): Effect.fn.Return<FollowedPart, never, PartFile> {
	return yield* checkReachable(format, before).pipe(
		Effect.catchTag(["FileUnavailable", "StepReaderMissing"], ({ reason }) =>
			Effect.succeed<FollowedPart>({ ...before, state: { _tag: "Unavailable", reason }, seen: Option.none() }),
		),
	);
});

const checkReachable = Effect.fnUntraced(function* (
	format: PartFormat,
	before: FollowedPart,
): Effect.fn.Return<FollowedPart, FileUnavailable | StepReaderMissing, PartFile> {
	const file = yield* PartFile;
	const version = yield* file.version;
	const seen = Option.some(version);
	if (Option.isSome(before.read) && isSame(before.read.value.version, version)) {
		return { ...before, state: before.read.value.outcome, seen };
	}
	if (Option.isSome(before.read) && !isSeen(before, version)) return { ...before, seen };

	const ended = (outcome: ReadOutcome, part = before.part): FollowedPart => ({
		state: outcome,
		part,
		seen,
		read: Option.some({ version, outcome }),
	});
	if (version.size > LARGEST_FILE) return ended({ _tag: "TooLarge", size: version.size });
	const bytes = yield* file.bytes;
	const after = yield* file.version;
	if (!isSame(version, after)) return { ...before, seen: Option.some(after) };
	return yield* readPart(format, bytes).pipe(
		Effect.map((part) =>
			ended({ _tag: "Following", saved: version.modified }, Option.some({ ...part, saved: version.modified })),
		),
		Effect.catchTag("PartUnreadable", ({ reason }) => Effect.succeed(ended({ _tag: "Unreadable", reason }))),
	);
});

/** Whether the state says what became of the file as the last check found it: not while a newer version waits. */
export function isRead({ state, seen, read }: FollowedPart): boolean {
	if (state._tag === "Unavailable") return true;
	return Option.isSome(seen) && Option.isSome(read) && isSame(read.value.version, seen.value);
}

function isSeen({ seen }: FollowedPart, version: FileVersion): boolean {
	return Option.isSome(seen) && isSame(seen.value, version);
}

function isSame(one: FileVersion, other: FileVersion): boolean {
	return one.size === other.size && one.modified === other.modified;
}
