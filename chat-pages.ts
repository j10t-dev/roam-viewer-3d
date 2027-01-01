// The pages that show a session, on its worker: an agent asks them all to bring a 3D view to the front, and each says
// whether it is. Nothing is stored.

import { arr, type FacetHost, int, method, obj, type PiRoamPrincipal, type Static } from "@earendil-works/pi-roam/v1";
import { admitBySessionAccess } from "@earendil-works/pi-roam/v1/worker";
import { Ask, ChatPage, PageAnswer, ViewId } from "./contract.ts";
import { viewerPlugin } from "./plugin.ts";

/** How long a page may take, asleep on a phone for one, before the agent is told that it didn't answer. */
const WAIT_MS = 3000;

/** What became of a view on the pages that show the session: how many have it in front, don't, and didn't answer. */
const OnPages = obj({ inFront: int(), behind: int(), silent: int() });
export type OnPages = Static<typeof OnPages>;

export const ChatPages = viewerPlugin.local("chat-pages", {
	version: 1,
	params: {},
	members: {
		asks: arr(Ask),
		bringForward: method(obj({ view: ViewId }), OnPages),
		answer: method(PageAnswer),
	},
});

type Waiting = { readonly answers: boolean[]; readonly expected: number; readonly settle: () => void };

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
			bringForward: ({ view }) => {
				const expected = pages.value.length;
				if (expected === 0) return Promise.resolve({ inFront: 0, behind: 0, silent: 0 });
				const ask = ++last;
				const answers: boolean[] = [];
				return new Promise((resolve) => {
					const settle = (): void => {
						clearTimeout(timer);
						waiting.delete(ask);
						if (!ended) asks.set(asks.value.filter((each) => each.ask !== ask));
						const inFront = answers.filter(Boolean).length;
						resolve({ inFront, behind: answers.length - inFront, silent: expected - answers.length });
					};
					const timer = setTimeout(settle, WAIT_MS);
					waiting.set(ask, { answers, expected, settle });
					asks.set([...asks.value, { ask, view }]);
				});
			},
			answer: async ({ ask, inFront }) => {
				const asked = waiting.get(ask);
				asked?.answers.push(inFront);
				if (asked !== undefined && asked.answers.length >= asked.expected) asked.settle();
				return null;
			},
		};
	});
	host.serve(
		ChatPage,
		(_params, _principal, _admitted, self) => {
			const pages = self.get(ChatPages, {});
			return { asks: () => pages.asks, answer: (answer, ctx) => pages.answer(answer, ctx) };
		},
		{ admit: admitBySessionAccess(ChatPage) },
	);
}
