// Serves the STEP reader (OpenCascade, compiled to WebAssembly by occt-import-js) to the page, which runs it in a worker
// of its own. Roam's page forbids turning text into code, which this library does when it starts. A worker follows the
// rules its own file comes with, so these files allow it there and the page stays as strict as it was.

import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pluginFile } from "@earendil-works/chord/plugins";
import { contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { Http, type HttpRouteOptions } from "@earendil-works/pi-roam/v1/server";
import { viewerPlugin } from "./plugin.ts";
import { STEP_READER_PATH } from "./step-reader-path.ts";

/** Serves the reader's three files. They are library code, the same for everyone, so no sign-in is asked. */
export function serveStepReader(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, viewerPlugin.id("step-reader"), (self) => {
		self.contribute(Http, {
			routes: {
				[`GET ${STEP_READER_PATH}/worker.js`]: script(() => pluginFile("step-worker.js")),
				[`GET ${STEP_READER_PATH}/occt-import-js.js`]: script(() => library("occt-import-js.js")),
				[`GET ${STEP_READER_PATH}/occt-import-js.wasm`]: served(
					() => library("occt-import-js.wasm"),
					"application/wasm",
				),
			},
		});
	});
}

const WORKER_RULES =
	"default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self'; frame-ancestors 'none'";

function script(path: () => string): HttpRouteOptions {
	return served(path, "text/javascript; charset=utf-8");
}

function served(path: () => string, mime: string): HttpRouteOptions {
	return {
		public: true,
		handler: async () => {
			const bytes = await readFile(path());
			return {
				kind: "bytes",
				mime,
				size: bytes.byteLength,
				read: async (offset, length) => bytes.subarray(offset, offset + length),
				headers: { "Content-Security-Policy": WORKER_RULES, "Cache-Control": "public, max-age=86400" },
			};
		},
	};
}

/** A file of the installed occt-import-js. */
function library(name: string): string {
	return createRequire(pluginFile("package.json")).resolve(`occt-import-js/dist/${name}`);
}
