// Runs the tests matching a pattern on a copy of the plugin as an install has it: with the packages it depends on, and
// Roam's own beside it. Roam 1.12.0's build refuses its own contracts when Roam's package lies inside the plugin's
// folder, where `npm install` puts it. Three files run at once: more only makes each cost more on a busy machine.
// Usage: node scripts/test.ts "test/*.test.ts"

import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const folder = mkdtempSync(join(tmpdir(), "roam-plugin-"));
const copy = join(folder, basename(ROOT));
try {
	cpSync(ROOT, copy, {
		recursive: true,
		filter: (source) => !["node_modules", ".git"].includes(relative(ROOT, source)),
	});
	for (const dependency of installedDependencies()) {
		cpSync(dependency, join(copy, relative(ROOT, dependency)), { recursive: true });
	}
	// It stands beside this one in a Roam too: what this plugin tells it is a fault where nobody listens.
	cpSync(join(ROOT, "node_modules/j10t-page-drawing"), join(folder, "page-drawing"), { recursive: true });
	symlinkSync(join(ROOT, "node_modules"), join(folder, "node_modules"));
	const { status } = spawnSync(
		process.execPath,
		[
			"--disable-warning=ExperimentalWarning",
			"--import",
			"./scripts/keep-builds.ts",
			"--import",
			"@earendil-works/pi-roam/v1/testing/register",
			"--test",
			"--test-concurrency=3",
			"--test-timeout=120000",
			"--test-force-exit",
			...process.argv.slice(2),
		],
		{
			cwd: copy,
			stdio: "inherit",
			env: { CHROMIUM_BIN: join(copy, "scripts", "chromium-with-webgl.sh"), ...process.env },
		},
	);
	process.exitCode = status ?? 1;
} finally {
	rmSync(folder, { recursive: true, force: true });
}

/**
 * The folders of the packages an install brings: what the plugin depends on, and what those do. Roam leaves out peers, and
 * so its own package, which another plugin's contract names as one.
 */
function installedDependencies(): string[] {
	type Package = { readonly dependencies?: Readonly<Record<string, string>> };
	const { packages } = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8")) as {
		readonly packages: Readonly<Record<string, Package>>;
	};
	const found = new Set<string>();
	const follow = (place: string): void => {
		for (const name of Object.keys(packages[place]?.dependencies ?? {})) {
			const folder = `node_modules/${name}`;
			if (found.has(folder)) continue;
			found.add(folder);
			follow(folder);
		}
	};
	follow("");
	return [...found].map((folder) => join(ROOT, folder));
}
