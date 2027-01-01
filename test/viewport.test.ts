import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Group, Mesh, Vector3 } from "three";
import { facingOf } from "../viewport.ts";

describe("facingOf", () => {
	it("GIVEN a sloped side of a part stretched upwards WHEN its facing is asked THEN it is that of the stretched side", () => {
		const piece = new Mesh();
		piece.scale.set(1, 1, 3);
		new Group().add(piece).updateMatrixWorld();

		const { x, y, z } = facingOf(new Vector3(1, 0, 1).normalize(), piece);

		// The side runs along (1, 0, -3) once stretched, so it faces along (3, 0, 1).
		assert.deepEqual(
			[x, y, z].map((share) => share.toFixed(3)),
			["0.949", "0.000", "0.316"],
		);
	});
});
