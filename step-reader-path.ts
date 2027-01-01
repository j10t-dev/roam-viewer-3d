import manifest from "./plugin.json" with { type: "json" };
import { viewerPlugin } from "./plugin.ts";

/**
 * Where the page loads the STEP reader's files from, without the file's name. Each version of the plugin has its own, as
 * browsers keep the files for a day and a mix of two versions would not work.
 */
export const STEP_READER_PATH = viewerPlugin.route(`step-reader/${manifest.version}`);
