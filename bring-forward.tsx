// The page's answer to an agent that shows a part: the 3D view comes to the front beside the chat. Roam's own way to
// show a thing leaves one that is open behind another tab where it is.

import { ShapesIcon, useAction, useHeld, useNarrowViewport, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type SideCommandsProps, sidePart, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Ask, ChatPage, type PageAnswer } from "./contract.ts";
import { cursorNow, putCursorBack } from "./cursor.ts";
import { messages } from "./messages.ts";
import { viewerWeb } from "./web-plugin.ts";

/** Whether the page shows a view now, by the view: its pane says so. */
export const InFront = viewerWeb.pageSlot<boolean>("in-front", { initial: false });

/**
 * A part of every open session that draws nothing. It is a side entry for its `commands` alone: Roam keeps those
 * mounted beside the chat whatever tab is in front. No menu offers the entry, and it has no view.
 */
export const bringsForward = sidePart({
	token: viewerWeb.sidePart<undefined>("brings-forward"),
	title: messages.message("kindTitle"),
	icon: ShapesIcon,
	opens: "open",
	component: () => null,
	commands: AnswerAgent,
});

const READ = ["asks"] as const;

function AnswerAgent({ session }: SideCommandsProps<undefined>): ReactNode {
	const hold = useHeld(ChatPage, { session }, READ);
	const { overlap } = useAction();
	const read = hold.kind === "ready" ? hold.held.can.read : undefined;
	if (hold.kind !== "ready" || read === undefined) return null;
	return hold.held.data.asks.map((ask) => (
		<BringForward
			ask={ask}
			key={ask.ask}
			onAnswer={(answer) => void overlap((context) => read.answer(answer, context))}
		/>
	));
}

/** Brings the view of `ask` to the front, and says once where it is. On a narrow screen, where one tab shows at a time, what is there stays. */
function BringForward({
	ask: { ask, view },
	onAnswer,
}: {
	readonly ask: Ask;
	readonly onAnswer: (answer: PageAnswer) => void;
}): ReactNode {
	const side = useSessionSide();
	const isNarrow = useNarrowViewport();
	const [inFront] = usePageSlot(InFront, view);
	const [hasTab, setHasTab] = useState(false);
	const answered = useRef(false);
	const cursor = useRef<Element | null>(null);

	// Its tab first, as Roam opens what an agent shows, and only then to the front: what follows the tabs can tell it
	// from one a person opened.
	useEffect(() => {
		side?.open(view, { focus: false });
		setHasTab(true);
	}, [side, view]);
	useEffect(() => {
		// Once only: whoever goes to another tab right after stays there, also while another page has yet to answer.
		if (!hasTab || answered.current || inFront || isNarrow) return;
		cursor.current = cursorNow();
		side?.open(view);
	}, [hasTab, inFront, isNarrow, side, view]);
	useEffect(() => {
		if (!hasTab || answered.current || !(inFront || isNarrow)) return;
		answered.current = true;
		putCursorBack(cursor.current);
		onAnswer({ ask, inFront });
	}, [ask, hasTab, inFront, isNarrow, onAnswer]);
	return null;
}
