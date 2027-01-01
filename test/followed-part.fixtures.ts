import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { FileUnavailable, type FileVersion, PartFile } from "../followed-part.ts";

/** A binary STL of a cuboid, in millimetres, one corner at the origin. */
export function cuboidStl(width: number, depth: number, height: number): ArrayBuffer {
	const corner = (at: number): number[] => [at & 1 ? width : 0, at & 2 ? depth : 0, at & 4 ? height : 0];
	const sides = [
		[0, 2, 3, 1],
		[4, 5, 7, 6],
		[0, 1, 5, 4],
		[2, 6, 7, 3],
		[0, 4, 6, 2],
		[1, 3, 7, 5],
	];
	const triangles = sides.flatMap(([a, b, c, d]) => [
		[a!, b!, c!],
		[a!, c!, d!],
	]);
	const stl = new DataView(new ArrayBuffer(84 + triangles.length * 50));
	stl.setUint32(80, triangles.length, true);
	triangles.forEach((triangle, at) => {
		triangle.flatMap(corner).forEach((mm, n) => {
			stl.setFloat32(84 + at * 50 + 12 + n * 4, mm, true);
		});
	});
	return stl.buffer;
}

/** A file in memory: a test saves it, cuts it off, or changes it while it is being read. */
export class MemoryFile {
	bytes: ArrayBuffer;
	modified: number;
	size: number;
	/** Why the machine can't be reached, while it can't. */
	away: string | undefined;
	/** How often the contents were read. */
	reads = 0;
	/** Runs while the contents are being read. */
	duringRead: () => void = () => {};

	constructor(bytes: ArrayBuffer, modified: number) {
		this.bytes = bytes;
		this.modified = modified;
		this.size = bytes.byteLength;
	}

	save(bytes: ArrayBuffer, modified: number): void {
		this.bytes = bytes;
		this.size = bytes.byteLength;
		this.modified = modified;
	}

	get layer(): Layer.Layer<PartFile> {
		const reached = <A>(answer: () => A): Effect.Effect<A, FileUnavailable> =>
			Effect.suspend(() =>
				this.away === undefined
					? Effect.succeed(answer())
					: Effect.fail(new FileUnavailable({ reason: this.away })),
			);
		return Layer.succeed(
			PartFile,
			PartFile.of({
				version: reached((): FileVersion => ({ size: this.size, modified: this.modified })),
				bytes: reached((): ArrayBuffer => {
					this.reads++;
					const read = this.bytes.slice(0);
					this.duringRead();
					return read;
				}),
			}),
		);
	}
}
