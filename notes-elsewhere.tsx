// The line that says which other files of this view have notes not sent yet, and brings such a file back.

import { type Context, lastName } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import type { FileOnMachine, ViewId } from "./contract.ts";
import { messages } from "./messages.ts";
import { written } from "./part-notes.ts";
import styles from "./part-view.module.css";
import { isSameFile, NotedFilesSlot, type ShownFile, UnsentSlot, unsentPart } from "./unsent-notes.ts";

/** Nothing while no file but `shown` has notes waiting in `view`. */
export function NotesElsewhere({
	view,
	shown,
	onShow,
}: {
	readonly view: ViewId;
	readonly shown: FileOnMachine;
	readonly onShow: (file: ShownFile, context: Context) => Promise<unknown>;
}): ReactNode {
	const [noted] = usePageSlot(NotedFilesSlot, view);
	const action = useAction();
	return (
		<>
			{noted
				.filter(({ file }) => !isSameFile(file, shown))
				.map((each) => (
					<NotesWaiting
						key={`${each.file.machine} ${each.file.path}`}
						file={each.file}
						view={view}
						disabled={action.pending}
						name={lastName(each.file.path) === lastName(shown.path) ? each.file.path : lastName(each.file.path)}
						onPress={() => void action.run((context) => onShow(each, context))}
					/>
				))}
			<ErrorLine text={action.error} />
		</>
	);
}

/** One file's line: how many notes wait on it. Nothing once they are sent. */
function NotesWaiting({
	view,
	file,
	name,
	disabled,
	onPress,
}: {
	readonly view: ViewId;
	readonly file: FileOnMachine;
	readonly name: string;
	readonly disabled: boolean;
	readonly onPress: () => void;
}): ReactNode {
	const { t } = useMessages(messages);
	const [unsent] = usePageSlot(UnsentSlot, unsentPart(view, file));
	const waiting = written(unsent?.notes ?? []).length;
	if (waiting === 0) return null;
	return (
		<button className={styles.elsewhere} disabled={disabled} onClick={onPress} type="button">
			{t("notesWaiting", waiting, name)}
		</button>
	);
}
