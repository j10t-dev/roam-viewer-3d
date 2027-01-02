// The page's answer to an agent that shows a part: the 3D view comes to the front beside the chat, and what its pane
// makes of the file goes back. Roam's own way to show a thing leaves one that is open behind another tab where it is.

import { ShapesIcon, useAction, useHeld, useNarrowViewport, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type SideCommandsProps, sidePart, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Ask, ChatPage, type Drawing, type FileOnMachine, type PageAnswer, type PageDrawing } from "./contract.ts";
import { cursorNow, putCursorBack } from "./cursor.ts";
import { messages } from "./messages.ts";
import { viewerWeb } from "./web-plugin.ts";

/** Whether the page shows a view now, by the view: its pane says so. */
export const InFront = viewerWeb.pageSlot<boolean>("in-front", { initial: false });

/** What a view's pane on this page last made of its file, and when that check began: its pane says so. */
export const LastDrawing = viewerWeb.pageSlot<
	(Drawing & { readonly file: FileOnMachine; readonly checkedAt: number }) | null
>("last-drawing", { initial: null });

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
			onDrawing={(drawing) => void overlap((context) => read.drew(drawing, context))}
		/>
	));
}

/**
 * Brings the view of `ask` to the front, and says once where it is. In front, it then says once what the pane made of
 * the file at a check after the ask. On a narrow screen, where one tab shows at a time, what is there stays.
 */
function BringForward({
	ask: { ask, view, file },
	onAnswer,
	onDrawing,
}: {
	readonly ask: Ask;
	readonly onAnswer: (answer: PageAnswer) => void;
	readonly onDrawing: (drawing: PageDrawing) => void;
}): ReactNode {
	const side = useSessionSide();
	const isNarrow = useNarrowViewport();
	const [inFront] = usePageSlot(InFront, view);
	const [hasTab, setHasTab] = useState(false);
	const [askedAt] = useState(() => Date.now());
	const [last] = usePageSlot(LastDrawing, view);
	/** Where the view was when this page said so, once it did. */
	const answered = useRef<boolean>(undefined);
	const reported = useRef(false);
	const cursor = useRef<Element | null>(null);

	// Its tab first, as Roam opens what an agent shows, and only then to the front: what follows the tabs can tell it
	// from one a person opened.
	useEffect(() => {
		side?.open(view, { focus: false });
		setHasTab(true);
	}, [side, view]);
	useEffect(() => {
		// Once only: whoever goes to another tab right after stays there, also while another page has yet to answer.
		if (!hasTab || answered.current !== undefined || inFront || isNarrow) return;
		cursor.current = cursorNow();
		side?.open(view);
	}, [hasTab, inFront, isNarrow, side, view]);
	useEffect(() => {
		if (!hasTab || answered.current !== undefined || !(inFront || isNarrow)) return;
		answered.current = inFront;
		putCursorBack(cursor.current);
		onAnswer({ ask, inFront });
	}, [ask, hasTab, inFront, isNarrow, onAnswer]);
	useEffect(() => {
		// A page that said the view is behind isn't counted among those the server waits for.
		if (reported.current || answered.current !== true || !inFront || last === null || last.checkedAt < askedAt)
			return;
		// The pane may still show the file from before the ask.
		if (last.file.machine !== file.machine || last.file.path !== file.path) return;
		reported.current = true;
		const { drawn, error } = last;
		onDrawing({ ask, drawing: { drawn, ...(error === undefined ? {} : { error }) } });
	}, [ask, askedAt, file, inFront, last, onDrawing]);
	return null;
}
