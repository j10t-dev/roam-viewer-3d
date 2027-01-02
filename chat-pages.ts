// The pages that show a session, on its worker: an agent asks them all to bring a 3D view to the front, and each says
// whether it is, and then what it made of the file. Nothing is stored.

import {
	arr,
	type FacetHost,
	int,
	method,
	obj,
	opt,
	type PiRoamPrincipal,
	type Static,
} from "@earendil-works/pi-roam/v1";
import { admitBySessionAccess } from "@earendil-works/pi-roam/v1/worker";
import { Ask, ChatPage, Drawing, FileOnMachine, PageAnswer, PageDrawing, ViewId } from "./contract.ts";
import { viewerPlugin } from "./plugin.ts";

/** How long a page may take, asleep on a phone for one, before the agent is told that it didn't answer. */
const WAIT_MS = 3000;
/**
 * How long after the ask a page with the view in front may take to draw the file: a file saved again is read at its
 * second look, up to four seconds on.
 */
export const DRAW_WAIT_MS = 8000;

/**
 * What became of a view on the pages that show the session: how many have it in front, don't, and didn't answer, and
 * what became of the file on those with it in front: drawn by one, or why not once all of them said.
 */
const OnPages = obj({ inFront: int(), behind: int(), silent: int(), drawing: opt(Drawing) });
export type OnPages = Static<typeof OnPages>;

export const ChatPages = viewerPlugin.local("chat-pages", {
	version: 2,
	params: {},
	members: {
		asks: arr(Ask),
		bringForward: method(obj({ view: ViewId, file: FileOnMachine }), OnPages),
		answer: method(PageAnswer),
		drew: method(PageDrawing),
	},
});

/** One ask under way: what the pages have said of it so far. */
type Waiting = {
	readonly answers: boolean[];
	readonly drawings: Drawing[];
	readonly settleIfDone: () => void;
	readonly settle: () => void;
};

/** Serves `ChatPages` and what each page holds of it (`ChatPage`) on `host`. */
export function serveChatPages(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ChatPages, (_params, self) => {
		const asks = self.writable<Ask[]>([]);
		const pages = host.references(ChatPage);
		const waiting = new Map<number, Waiting>();
		let last = 0;
		let ended = false;
		self.open(
			async () => null,
			() => {
				ended = true;
				for (const { settle } of waiting.values()) settle();
			},
		);
		return {
			asks: self.derive([asks], ([now]) => now),
			bringForward: ({ view, file }) => {
				const expected = pages.value.length;
				if (expected === 0) return Promise.resolve({ inFront: 0, behind: 0, silent: 0 });
				const ask = ++last;
				const answers: boolean[] = [];
				const drawings: Drawing[] = [];
				return new Promise((resolve) => {
					let isAwaitingPages = true;
					const settle = (): void => {
						clearTimeout(forPages);
						clearTimeout(forDrawing);
						waiting.delete(ask);
						if (!ended) asks.set(asks.value.filter((each) => each.ask !== ask));
						const inFront = answers.filter(Boolean).length;
						// A page that couldn't read the file may lack what another has, so one that drew it counts, and a
						// failure only once no page with the view in front may still draw it.
						const drawing =
							drawings.find(({ drawn }) => drawn) ?? (drawings.length >= inFront ? drawings[0] : undefined);
						resolve({
							inFront,
							behind: answers.length - inFront,
							silent: expected - answers.length,
							...(drawing === undefined ? {} : { drawing }),
						});
					};
					const settleIfDone = (): void => {
						if (isAwaitingPages && answers.length < expected) return;
						const inFront = answers.filter(Boolean).length;
						if (inFront === 0 || drawings.length >= inFront || drawings.some(({ drawn }) => drawn)) settle();
					};
					const forPages = setTimeout(() => {
						isAwaitingPages = false;
						settleIfDone();
					}, WAIT_MS);
					const forDrawing = setTimeout(settle, DRAW_WAIT_MS);
					waiting.set(ask, { answers, drawings, settleIfDone, settle });
					asks.set([...asks.value, { ask, view, file }]);
				});
			},
			answer: async ({ ask, inFront }) => {
				const asked = waiting.get(ask);
				asked?.answers.push(inFront);
				asked?.settleIfDone();
				return null;
			},
			drew: async ({ ask, drawing }) => {
				const asked = waiting.get(ask);
				asked?.drawings.push(drawing);
				asked?.settleIfDone();
				return null;
			},
		};
	});
	host.serve(
		ChatPage,
		(_params, _principal, _admitted, self) => {
			const pages = self.get(ChatPages, {});
			return {
				asks: () => pages.asks,
				answer: (answer, ctx) => pages.answer(answer, ctx),
				drew: (drawing, ctx) => pages.drew(drawing, ctx),
			};
		},
		{ admit: admitBySessionAccess(ChatPage) },
	);
}
