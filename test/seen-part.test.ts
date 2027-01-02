// What lies under a mark on a part, and the words for it. Two blocks of 10 mm stand side by side, one from X 0 and one
// from X 20, seen straight from the front without perspective: 10 pixels are a millimetre, and the canvas has its top
// left corner at 100, 50, where X is 0 and Z is 10.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Area } from "j10t-page-drawing/contract.web";
import { BoxGeometry, Group, Matrix4, Mesh, OrthographicCamera } from "three";
import { partOf } from "../part.ts";
import { type PartSeen, whatIsSeen } from "../seen-part.ts";

const spot = (left: number, top: number): Area => ({ left, top, width: 0, height: 0 });

/** A block of 10 mm with its front left corner at `x`, `y` on the ground, as a body of its own. */
function block(name: string, x: number, y = 0): Group {
	const mesh = new Mesh(new BoxGeometry(10, 10, 10));
	mesh.position.set(x + 5, y + 5, 5);
	const body = new Group().add(mesh);
	body.name = name;
	return body;
}

function seenFromFront(...bodies: readonly Group[]): PartSeen {
	const camera = new OrthographicCamera(-15, 15, 5, -5, 1, 1000);
	camera.up.set(0, 0, 1);
	camera.position.set(15, -50, 5);
	camera.lookAt(15, 0, 5);
	camera.updateMatrixWorld();
	return {
		part: partOf(new Group().add(...bodies)),
		toCanvas: new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
		canvas: { left: 100, top: 50, width: 300, height: 100 },
	};
}

describe("whatIsSeen", () => {
	const both = whatIsSeen(seenFromFront(block("Lid", 0), block("Hopper", 20)), "plate.3mf");

	it("GIVEN a spot on a named body WHEN it is asked THEN the body, the point in the file and where that side faces are told", () => {
		assert.deepEqual(both(spot(325, 80)), [
			'"Hopper" (body 2 of 2 in "plate.3mf"), at X 22.5, Y 0, Z 7 in the file\'s millimetres, on a side that faces front',
		]);
	});

	it("GIVEN an area over both bodies WHEN it is asked THEN both are told with what of them is in it, the most covered first", () => {
		const told = both({ left: 180, top: 50, width: 200, height: 100 });

		assert.equal(told.length, 2);
		assert.match(
			told[0] ?? "",
			/^"Hopper" \(body 2 of 2 in "plate\.3mf"\), X 20\.\d to 27\.\d, Y 0, Z 0\.\d to 9\.\d in /,
		);
		assert.match(
			told[1] ?? "",
			/^"Lid" \(body 1 of 2 in "plate\.3mf"\), X 8\.\d to 9\.\d, Y 0, Z 0\.\d to 9\.\d in /,
		);
	});

	it("GIVEN a body behind another WHEN a spot is asked THEN only the one in front is told", () => {
		const seen = whatIsSeen(seenFromFront(block("Behind", 0, 30), block("In front", 0)), "plate.3mf");

		assert.match(seen(spot(150, 100)).join("; "), /^"In front" \(body 2 of 2[^;]*$/);
	});

	it("GIVEN a spot just beside a body WHEN it is asked THEN it is told as beside it, and further off nothing is", () => {
		assert.deepEqual(both(spot(208, 100)), ['just beside "Lid" (body 1 of 2 in "plate.3mf")']);
		assert.deepEqual(both(spot(250, 100)), []);
	});

	it("GIVEN a spot near two bodies WHEN it is asked THEN the nearer one is told, not the larger", () => {
		const pin = block("Pin", 0);
		pin.scale.set(0.1, 1, 0.1);
		// The pin ends at X 1 and Z 1, 2 pixels from the spot; the wall begins at X 2.6, 14 pixels from it.
		const seen = whatIsSeen(seenFromFront(block("Wall", 2.6), pin), "plate.3mf");

		assert.deepEqual(seen(spot(112, 145)), ['just beside "Pin" (body 2 of 2 in "plate.3mf")']);
	});

	it("GIVEN an old version laid over the part WHEN what was taken away is marked THEN that is told, with what lies behind it", () => {
		const old = seenFromFront(block("Lid", 0), block("Rib", 0, -5), block("Gone", 20)).part;
		const seen = whatIsSeen({ ...seenFromFront(block("Lid", 0)), old }, "lid.3mf");

		assert.match(
			seen(spot(150, 100)).join("; "),
			/^what was taken away since the old version laid over it, at X 5, Y -5, Z 5 in [^;]*; behind it "Lid" in "lid\.3mf", at X 5, Y 0, Z 5 in [^;]*$/,
		);
		assert.match(
			seen(spot(325, 80)).join("; "),
			/^what was taken away since the old version laid over it, at X 22\.5[^;]*$/,
		);
		const same = whatIsSeen(
			{ ...seenFromFront(block("Lid", 0)), old: seenFromFront(block("Lid", 0)).part },
			"lid.3mf",
		);
		assert.match(same(spot(150, 100)).join("; "), /^"Lid" in "lid\.3mf", at [^;]*$/);
	});

	it("GIVEN a mark beside the canvas WHEN it is asked THEN nothing is told", () => {
		assert.deepEqual(both(spot(95, 100)), []);
		assert.deepEqual(both({ left: 0, top: 50, width: 90, height: 50 }), []);
		assert.deepEqual(both({ left: 0, top: 50, width: 100, height: 50 }), []);
	});

	it("GIVEN bodies without a name WHEN one is asked THEN it is told by its place in the file", () => {
		const seen = whatIsSeen(seenFromFront(block("", 0), block("", 20)), "plate.3mf");

		assert.match(seen(spot(325, 80)).join("; "), /^body 2 of 2 in "plate\.3mf", at X 22\.5/);
	});

	it("GIVEN a file with one body WHEN it is asked THEN the file's name stands for it, and a name of its own before it", () => {
		const asked = (name: string): string =>
			whatIsSeen(seenFromFront(block(name, 0)), "Hopper with strip - W60.stl")(spot(150, 100)).join("; ");

		assert.match(asked(""), /^"Hopper with strip - W60\.stl", at X 5, Y 0, Z 5 in /);
		assert.match(asked('Wheel "A"\n2'), /^"Wheel 'A' 2" in "Hopper with strip - W60\.stl", at X 5/);
	});

	it("GIVEN more bodies under a mark than can be read WHEN it is asked THEN the rest are counted", () => {
		const thin = Array.from({ length: 12 }, (_, place) => {
			const body = block(`Rib ${place}`, 0);
			body.scale.x = 0.1;
			body.position.x = 2 * place;
			return body;
		});

		const told = whatIsSeen(seenFromFront(...thin), "ribs.3mf")({ left: 100, top: 50, width: 300, height: 100 });

		assert.deepEqual([told.length, told.at(-1)], [9, "4 more bodies"]);
	});
});
