import { formatNumber, formatTime } from "@earendil-works/pi-roam/v1";
import { viewerPlugin } from "./plugin.ts";

const SAVED: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };
const TENTHS: Intl.NumberFormatOptions = { maximumFractionDigits: 1 };
const WHOLE: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };

/** `words`, some of them another program's, with a capital and a full stop. */
function sentence(words: string): string {
	const ended = /[.!?]$/.test(words) ? words : `${words}.`;
	return ended.charAt(0).toUpperCase() + ended.slice(1);
}

/** The texts people read. */
export const messages = viewerPlugin.messages({
	en: {
		kindTitle: "3D view",
		view: "3D view",
		tickRead: "See the part",
		tickWrite: "Choose the file",
		notAPart: "A 3D view opens STL, 3MF and STEP files.",
		empty: "No file chosen yet. A 3D view shows an STL, 3MF or STEP file and follows it as it changes.",
		chooseFile: "Choose file…",
		chooseTitle: "Choose a part file",
		machine: "Machine",
		noMachine: "There is no machine here to choose a file on.",
		resetView: "Reset view",
		part: (name: string) => `${name} in 3D. Drag to turn it, scroll or pinch to zoom.`,
		where: (machine: string, folder: string) => `${machine} · ${folder}`,
		size: (width: number, depth: number, height: number) =>
			`${formatNumber(width, TENTHS)} × ${formatNumber(depth, TENTHS)} × ${formatNumber(height, TENTHS)} mm`,
		opening: "Opening…",
		following: (saved: number) => `Following · saved ${formatTime(saved, SAVED)}`,
		updated: "Updated just now",
		readingNewer: "Reading a newer version…",
		tooLarge: (bytes: number, largest: number) =>
			`This file is ${formatNumber(bytes / 1e6, WHOLE)} MB. A 3D view opens files of up to ${formatNumber(largest / 1e6, WHOLE)} MB.`,
		unreadable: (reason: string) => sentence(`This version can’t be read: ${reason}`),
		unavailable: (reason: string) => `${sentence(reason)} Trying again.`,
		showChanges: (old: string) => `Show what changed since ${old}`,
		added: "Added",
		taken: "Taken away",
		same: "As it was",
		oldVersion: (state: string) => `Old version: ${state}`,
		noAccess: "You can’t read files on this machine from here.",
		lastVersion: "Showing the last version.",
		tapForNote: "Tap the part to leave a note.",
		tapForMore: "Tap the part for another note.",
		noMoreNotes: "That is as many notes as one message takes.",
		notes: "Notes on this part",
		noteLabel: "Your note",
		notePlaceholder: "What’s wrong here? Enter keeps it.",
		spot: (number: number, facing: string, x: number, y: number, z: number) =>
			`${number} · Faces ${facing} · X ${formatNumber(x, TENTHS)}, Y ${formatNumber(y, TENTHS)}, Z ${formatNumber(z, TENTHS)} mm`,
		takeBack: "Take back",
		keepNote: "Keep",
		sendNotes: (notes: number) => (notes < 2 ? "Send note" : `Send ${notes} notes`),
		notesWaiting: (notes: number, file: string) =>
			`${notes < 2 ? "1 note" : `${notes} notes`} on ${file} not sent yet`,
		noWebgl: "This browser can’t draw in 3D: WebGL is off or missing.",
	},
});
