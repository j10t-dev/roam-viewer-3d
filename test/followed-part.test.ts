import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import { checkPart, type FollowedPart, followPart, isRead, NOT_LOOKED } from "../followed-part.ts";
import { cuboidStl, MemoryFile } from "./followed-part.fixtures.ts";

const OLD = cuboidStl(30, 20, 10);
const NEW = cuboidStl(30, 20, 15);
const HALF_OF_NEW = NEW.slice(0, 400);

/** What the pane shows: its state, and the size of the part in it. */
const shown = ({ state, part }: FollowedPart) => ({
	state,
	part: Option.getOrNull(Option.map(part, ({ width, depth, height }) => [width, depth, height])),
});

describe("checkPart", () => {
	/** Checks `file` `times` times, starting from what the pane had `before`. */
	const check = async (file: MemoryFile, before: FollowedPart = NOT_LOOKED, times = 1): Promise<FollowedPart> => {
		let followed = before;
		for (let n = 0; n < times; n++) {
			followed = await Effect.runPromise(checkPart("stl", followed).pipe(Effect.provide(file.layer)));
		}
		return followed;
	};

	describe("a file that is there", () => {
		it("GIVEN a view just opened WHEN the file is first checked THEN its part shows at once", async () => {
			const opened = await check(new MemoryFile(OLD, 1000));

			assert.deepEqual(shown(opened), { state: { _tag: "Following", saved: 1000 }, part: [30, 20, 10] });
		});

		it("GIVEN a part showing WHEN the file stays the same THEN it is not read again", async () => {
			const file = new MemoryFile(OLD, 1000);

			const later = await check(file, await check(file), 3);

			assert.deepEqual(shown(later), { state: { _tag: "Following", saved: 1000 }, part: [30, 20, 10] });
			assert.equal(file.reads, 1);
		});

		it("GIVEN a file over 100 MB WHEN it is checked THEN its size is said and it is not read", async () => {
			const file = new MemoryFile(OLD, 1000);
			file.size = 140_000_000;

			const opened = await check(file);

			assert.deepEqual(shown(opened), { state: { _tag: "TooLarge", size: 140_000_000 }, part: null });
			assert.equal(file.reads, 0);
		});
	});

	describe("a file saved again", () => {
		it("GIVEN a part showing WHEN the file is saved again THEN the new part shows once two checks agree", async () => {
			const file = new MemoryFile(OLD, 1000);
			const opened = await check(file);
			file.save(NEW, 2000);

			const first = await check(file, opened);
			const second = await check(file, first);

			assert.deepEqual(
				[shown(first), shown(second)],
				[
					{ state: { _tag: "Following", saved: 1000 }, part: [30, 20, 10] },
					{ state: { _tag: "Following", saved: 2000 }, part: [30, 20, 15] },
				],
			);
		});

		it("GIVEN a save that stops halfway WHEN it is read THEN the last part stays, and the whole file shows after", async () => {
			const file = new MemoryFile(OLD, 1000);
			const opened = await check(file);
			file.save(HALF_OF_NEW, 2000);

			const halfway = await check(file, opened, 2);
			file.save(NEW, 3000);
			const whole = await check(file, halfway, 2);

			assert.equal(halfway.state._tag, "Unreadable");
			assert.deepEqual(shown(halfway).part, [30, 20, 10]);
			assert.deepEqual(shown(whole), { state: { _tag: "Following", saved: 3000 }, part: [30, 20, 15] });
		});

		it("GIVEN a file that changes while it is read WHEN that read ends THEN it is not shown", async () => {
			const file = new MemoryFile(OLD, 1000);
			const opened = await check(file);
			file.save(NEW, 2000);
			file.duringRead = () => file.save(OLD, 3000);

			const interrupted = await check(file, opened, 2);

			assert.deepEqual(shown(interrupted), { state: { _tag: "Following", saved: 1000 }, part: [30, 20, 10] });
		});
	});

	describe("whether the state is about the file as it is", () => {
		it("GIVEN a file saved again WHEN only one check has found it THEN the state is not about it until the next one read it", async () => {
			const file = new MemoryFile(OLD, 1000);
			const opened = await check(file);
			file.save(NEW, 2000);

			const first = await check(file, opened);
			const second = await check(file, first);

			assert.deepEqual([NOT_LOOKED, opened, first, second].map(isRead), [false, true, false, true]);
		});

		it("GIVEN a file that can't be reached WHEN it is checked THEN the state says what became of it", async () => {
			const file = new MemoryFile(OLD, 1000);
			file.away = "desk is off";

			assert.equal(isRead(await check(file)), true);
		});
	});

	describe("a machine that can't be reached", () => {
		it("GIVEN a part showing WHEN the machine goes away and comes back THEN the part stays and is not read again", async () => {
			const file = new MemoryFile(OLD, 1000);
			const opened = await check(file);
			file.away = "desk is off";
			const away = await check(file, opened);
			file.away = undefined;

			const back = await check(file, away);

			assert.deepEqual(
				[shown(away), shown(back)],
				[
					{ state: { _tag: "Unavailable", reason: "desk is off" }, part: [30, 20, 10] },
					{ state: { _tag: "Following", saved: 1000 }, part: [30, 20, 10] },
				],
			);
			assert.equal(file.reads, 1);
		});

		it("GIVEN nothing showing yet WHEN the machine comes back THEN the part shows at the next check", async () => {
			const file = new MemoryFile(OLD, 1000);
			file.away = "desk is off";
			const away = await check(file);
			file.away = undefined;

			const back = await check(file, away);

			assert.deepEqual(shown(away), { state: { _tag: "Unavailable", reason: "desk is off" }, part: null });
			assert.deepEqual(shown(back), { state: { _tag: "Following", saved: 1000 }, part: [30, 20, 10] });
		});
	});
});

describe("followPart", () => {
	const nextMillisecond = (): void => {
		const now = Date.now();
		while (Date.now() === now);
	};

	it("GIVEN an agent that asks while a check is under way WHEN that check ends THEN it is dated before the ask", async () => {
		const file = new MemoryFile(OLD, 1000);
		let askedAt = 0;
		file.duringRead = () => {
			nextMillisecond();
			askedAt = Date.now();
			nextMillisecond();
		};
		const told = Promise.withResolvers<number>();

		const following = Effect.runFork(
			followPart("stl", NOT_LOOKED, (_, checkedAt) => told.resolve(checkedAt)).pipe(Effect.provide(file.layer)),
		);
		const checkedAt = await told.promise;
		await Effect.runPromise(Fiber.interrupt(following));

		assert.ok(checkedAt < askedAt, `dated ${checkedAt}, asked ${askedAt}`);
	});
});
