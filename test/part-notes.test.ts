import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Box3, Vector3 } from "three";
import {
	facingWords,
	notesMessage,
	type PartNote,
	type Point,
	pictureNames,
	type Spot,
	withOpened,
	withTap,
} from "../part-notes.ts";

const point = (x: number, y: number, z: number): Point => ({ x, y, z });
const spotAt = (x: number, y: number, z: number, facing = point(0, 0, 1)): Spot => ({
	at: point(x, y, z),
	facing,
	seenFrom: { eye: point(0, -100, 50), target: point(0, 0, 0), aspect: 1 },
});
const SAVED = Date.UTC(2027, 0, 1, 12, 1, 7, 400);
const note = (text: string, spot: Spot = spotAt(1, 2, 3), saved = SAVED): PartNote => ({ spot, saved, text });

describe("facingWords", () => {
	const cases: [[number, number, number], string][] = [
		[[0, 0, 1], "up"],
		[[0, 0, -1], "down"],
		[[0, -1, 0], "front"],
		[[0, 1, 0], "back"],
		[[-1, 0, 0], "left"],
		[[1, 0, 0], "right"],
		[[0, -0.6, 0.8], "up and front"],
		[[0.1, 0, 0.995], "up"],
	];
	for (const [facing, words] of cases) {
		it(`GIVEN a surface facing (${facing}) WHEN it is described THEN it faces ${words}`, () => {
			assert.equal(facingWords(point(...facing)), words);
		});
	}
});

describe("withTap", () => {
	it("GIVEN a written note WHEN another spot is tapped THEN the note stays and a new one is being written", () => {
		const first = note("Too thin");
		const second = note("", spotAt(4, 5, 6));

		assert.deepEqual(withTap([first], 0, second), { notes: [first, second], writing: 1 });
	});

	it("GIVEN a note with no words yet WHEN another spot is tapped THEN that note moves there", () => {
		const moved = note("", spotAt(4, 5, 6));

		assert.deepEqual(withTap([note("Too thin"), note(" ")], 1, moved), {
			notes: [note("Too thin"), moved],
			writing: 1,
		});
	});

	it("GIVEN 16 written notes WHEN another spot is tapped THEN nothing is added", () => {
		const full = Array.from({ length: 16 }, () => note("Too thin"));

		assert.deepEqual(withTap(full, undefined, note("")), { notes: full, writing: undefined });
	});
});

describe("withOpened", () => {
	it("GIVEN a note with no words yet WHEN a later one is opened THEN the blank goes and that one is being written", () => {
		const notes = [note("Too thin"), note(" "), note("Round this")];

		assert.deepEqual(withOpened(notes, 2), { notes: [note("Too thin"), note("Round this")], writing: 1 });
	});

	it("GIVEN written notes WHEN one is opened THEN they stay as they are", () => {
		const notes = [note("Too thin"), note("Round this")];

		assert.deepEqual(withOpened(notes, 0), { notes, writing: 0 });
	});
});

describe("pictureNames", () => {
	const cases: [number, string[]][] = [
		[1, ["spot 1"]],
		[4, ["spots 1 to 4"]],
		[5, ["spots 1 to 4", "spot 5"]],
		[9, ["spots 1 to 4", "spots 5 to 8", "spot 9"]],
	];
	for (const [notes, spots] of cases) {
		it(`GIVEN ${notes} notes WHEN their pictures are named THEN each says which spots it shows`, () => {
			assert.deepEqual(
				pictureNames("/parts/bracket.3mf", notes),
				spots.map((shown) => `bracket.3mf ${shown}.jpg`),
			);
		});
	}

	it("GIVEN a file name as long as a name may be WHEN its picture is named THEN that name is no longer than one", () => {
		const [name = ""] = pictureNames(`/parts/${"é".repeat(251)}.stl`, 2);

		assert.match(name, / spots 1 to 2\.jpg$/);
		assert.ok(new TextEncoder().encode(name).length <= 255);
	});
});

describe("notesMessage", () => {
	const part = {
		path: "/parts/bracket.3mf",
		machine: "laptop",
		saved: SAVED,
		box: new Box3(new Vector3(0, 0, 0), new Vector3(30, 20, 10.44)),
	};

	it("GIVEN two notes WHEN they are sent THEN the agent reads each with its spot, then the file and its axes", () => {
		const message = notesMessage(
			[note("Make this 3 mm.", spotAt(14.04, -0.01, 7.6, point(0, -1, 0))), note("Round this edge.")],
			part,
		);

		assert.equal(
			message,
			`1. Make this 3 mm.
Spot 1: X 14, Y 0, Z 7.6 mm. The surface faces front (0, -1, 0).

2. Round this edge.
Spot 2: X 1, Y 2, Z 3 mm. The surface faces up (0, 0, 1).

On \`/parts/bracket.3mf\` (laptop) as saved at 2027-01-01 12:01:07 UTC. If it was saved again since, check where the spots are now. The picture shows each spot as a numbered dot. Spots are in the file's own millimetres: Z up, front towards -Y. The part spans X 0 to 30, Y 0 to 20, Z 0 to 10.4.`,
		);
	});

	it("GIVEN an old version laid over the part WHEN a note is sent THEN the agent reads what the colours in the picture mean", () => {
		const message = notesMessage([note("Too thin")], { ...part, laidOver: "/parts/bracket-old.3mf" });

		assert.match(message, /green was added since `\/parts\/bracket-old\.3mf`, and see-through coral was taken away/);
	});

	it("GIVEN a file saved again since a note was written WHEN it is sent THEN that note says so", () => {
		const message = notesMessage([note("Old", undefined, 500), note("New")], part);

		assert.match(message, /Spot 1: .*\(0, 0, 1\)\. The file was saved again after this note\.\n/);
		assert.match(message, /Spot 2: .*\(0, 0, 1\)\.\n/);
	});
});
