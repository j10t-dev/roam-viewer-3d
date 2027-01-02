// Runs in a worker, for one STEP file: takes its bytes and answers its `solids` as triangles in millimetres with the
// names and colours the file gives them, or why the file was `refused`, or that the reader was `notLoaded`.

importScripts("occt-import-js.js");

globalThis.onmessage = async ({ data }) => {
	const reader = await occtimportjs({ locateFile: (name) => name }).catch(() => undefined);
	if (reader === undefined) {
		postMessage({ notLoaded: "The STEP reader could not be loaded." });
		return;
	}
	try {
		const { success, meshes } = reader.ReadStepFile(new Uint8Array(data), { linearUnit: "millimeter" });
		if (!success) throw new Error("OpenCascade found no STEP model in it");
		const solids = meshes.map(({ name, attributes, index, color, brep_faces }) => ({
			name,
			positions: new Float32Array(attributes.position.array),
			triangles: new Uint32Array(index.array),
			colour: color,
			faces: brep_faces
				.filter((face) => face.color !== null)
				.map((face) => ({ first: face.first, last: face.last, colour: face.color })),
		}));
		postMessage(
			{ solids },
			solids.flatMap(({ positions, triangles }) => [positions.buffer, triangles.buffer]),
		);
	} catch (error) {
		postMessage({ refused: error instanceof Error ? error.message : "OpenCascade gave up on it" });
	}
};
