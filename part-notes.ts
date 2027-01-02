// Notes a person leaves on spots of a part, until they send them: what a note holds, and the message the agent gets.

import { arr, lastName, num, obj, type Static, str } from "@earendil-works/pi-roam/v1";
import type { Box3 } from "three";

/** How many notes share one picture. */
export const NOTES_PER_PICTURE = 4;
/** How many notes one message takes: a message may carry four pictures. */
export const MOST_NOTES = 4 * NOTES_PER_PICTURE;

const Point = obj({ x: num(), y: num(), z: num() });
export type Point = Static<typeof Point>;

/**
 * A spot on a part's surface, in the file's own millimetres: where it is, which way the surface faces there (one long),
 * and from where the person saw it.
 */
const Spot = obj({
	at: Point,
	facing: Point,
	seenFrom: obj({ eye: Point, target: Point, aspect: num() }),
});
export type Spot = Static<typeof Spot>;

/** A note on a spot, of the version of the file saved at `saved`. Without words while it is being written. */
const PartNote = obj({ spot: Spot, saved: num(), text: str({ max: 4000 }) });
export type PartNote = Static<typeof PartNote>;

/** The notes not sent yet, with the id they will be sent under, so that sending the same ones twice counts once. */
export const UnsentNotes = obj({ requestId: str(), notes: arr(PartNote, { max: MOST_NOTES }) });
export type UnsentNotes = Static<typeof UnsentNotes>;

/** Notes on a part, and which of them is being written. */
type Writing = { readonly notes: readonly PartNote[]; readonly writing: number | undefined };

/** `notes` after a tap on a free spot: a note still without words moves there, else a new one starts, if there is room. */
export function withTap(notes: readonly PartNote[], writing: number | undefined, tapped: PartNote): Writing {
	if (writing !== undefined && isBlank(notes[writing])) return { notes: notes.with(writing, tapped), writing };
	if (notes.length >= MOST_NOTES) return { notes, writing };
	return { notes: [...notes, tapped], writing: notes.length };
}

/** `notes` once the one at `opened` is opened to write in: any other still without words goes. */
export function withOpened(notes: readonly PartNote[], opened: number): Writing {
	const kept = notes.filter((note, index) => index === opened || !isBlank(note));
	const note = notes[opened];
	return { notes: kept, writing: note === undefined ? undefined : kept.indexOf(note) };
}

/** The notes with words in them: what is listed and sent. */
export function written(notes: readonly PartNote[]): readonly PartNote[] {
	return notes.filter((note) => !isBlank(note));
}

function isBlank(note: PartNote | undefined): boolean {
	return note === undefined || note.text.trim() === "";
}

/** The part the notes are on: its file, the name of the file's machine, and the version and size now. */
export type NotedPart = {
	readonly path: string;
	readonly machine: string;
	readonly saved: number;
	readonly box: Pick<Box3, "min" | "max">;
	/** The file of the old version laid over the part, if one is. */
	readonly laidOver?: string | undefined;
};

/**
 * What the agent reads: each note with its spot, then which version of which file it is and how its axes run. A message
 * waits while the agent works, and it may save the file meanwhile.
 */
export function notesMessage(notes: readonly PartNote[], { path, machine, saved, box, laidOver }: NotedPart): string {
	const spots = notes.map(({ spot: { at, facing }, saved: noted, text }, index) => {
		const number = index + 1;
		const point = `X ${tenths(at.x)}, Y ${tenths(at.y)}, Z ${tenths(at.z)} mm`;
		const direction = `${facingWords(facing)} (${[facing.x, facing.y, facing.z].map(hundredths).join(", ")})`;
		const older = noted === saved ? "" : " The file was saved again after this note.";
		return `${number}. ${text.trim()}\nSpot ${number}: ${point}. The surface faces ${direction}.${older}`;
	});
	const spans = (["x", "y", "z"] as const).map(
		(axis) => `${axis.toUpperCase()} ${tenths(box.min[axis])} to ${tenths(box.max[axis])}`,
	);
	const colours =
		laidOver === undefined
			? ""
			: ` In the picture, green was added since \`${laidOver}\`, and see-through coral was taken away: it is not in this file.`;
	return [
		...spots,
		`On \`${path}\` (${machine}) as saved at ${inUtc(saved)}. If it was saved again since, check where the spots are now. The picture shows each spot as a numbered dot. Spots are in the file's own millimetres: Z up, front towards -Y. The part spans ${spans.join(", ")}.${colours}`,
	].join("\n\n");
}

/** `time` to the second, such as "2027-01-01 12:01:07 UTC". */
function inUtc(time: number): string {
	return `${new Date(time).toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

/** Which way a surface faces, in words: each side that makes up a good part of the direction, the strongest first. */
export function facingWords({ x, y, z }: Point): string {
	const GOOD_PART = 0.35;
	return [
		{ share: z, more: "up", less: "down" },
		{ share: y, more: "back", less: "front" },
		{ share: x, more: "right", less: "left" },
	]
		.filter(({ share }) => Math.abs(share) > GOOD_PART)
		.sort((one, other) => Math.abs(other.share) - Math.abs(one.share))
		.map(({ share, more, less }) => (share > 0 ? more : less))
		.join(" and ");
}

/** The names the pictures of `notes` notes on the file at `path` are sent under, each saying which spots it shows. */
export function pictureNames(path: string, notes: number): string[] {
	// Short enough for a file's name on any machine, whatever letters are in it.
	const part = [...lastName(path)].slice(0, 50).join("");
	return Array.from({ length: Math.ceil(notes / NOTES_PER_PICTURE) }, (_, index) => {
		const first = index * NOTES_PER_PICTURE + 1;
		const last = Math.min(notes, first + NOTES_PER_PICTURE - 1);
		return `${part} ${first === last ? `spot ${first}` : `spots ${first} to ${last}`}.jpg`;
	});
}

/** `value` to a tenth, the most a tap is worth, and never "-0". */
export function tenths(value: number): string {
	return String(Math.round(value * 10) / 10 + 0);
}

function hundredths(value: number): string {
	return String(Math.round(value * 100) / 100 + 0);
}
