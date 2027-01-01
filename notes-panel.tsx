// Under the part: the note being written, or those waiting to be sent.

import { Button, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { KeyboardEvent, ReactNode } from "react";
import { messages } from "./messages.ts";
import { facingWords, MOST_NOTES, written } from "./part-notes.ts";
import styles from "./part-view.module.css";
import type { PartNotes } from "./use-part-notes.ts";

/** The notes of a part, and the buttons for them. `onSend` sends them all. Nothing while there are none. */
export function NotesPanel({
	partNotes,
	onSend,
}: {
	readonly partNotes: PartNotes;
	readonly onSend: () => void;
}): ReactNode {
	const { t } = useMessages(messages);
	const { notes, writing, sending, error, write, keep, takeBack, open } = partNotes;
	if (notes.length === 0) return null;
	const note = writing === undefined ? undefined : notes[writing];
	const ready = written(notes).length;
	const sendAll = (
		<Button density="compact" disabled={ready === 0} onClick={onSend} pending={sending}>
			{t("sendNotes", ready)}
		</Button>
	);
	return (
		<section aria-label={t("notes")} className={styles.notes}>
			{note === undefined || writing === undefined ? (
				<>
					<ol className={styles.noteList}>
						{notes.map(({ text }, index) => (
							// A note is told apart by its number alone: two may say the same of two spots.
							// biome-ignore lint/suspicious/noArrayIndexKey: the number is what the row shows and opens.
							<li key={index}>
								<button className={styles.noteRow} disabled={sending} onClick={() => open(index)} type="button">
									<b>{index + 1}</b>
									<span>{text}</span>
								</button>
							</li>
						))}
					</ol>
					<div className={styles.noteActions}>
						<span className={styles.quiet}>{t(notes.length < MOST_NOTES ? "tapForMore" : "noMoreNotes")}</span>
						{sendAll}
					</div>
				</>
			) : (
				<>
					<span className={styles.quiet}>
						{t(
							"spot",
							writing + 1,
							facingWords(note.spot.facing),
							note.spot.at.x,
							note.spot.at.y,
							note.spot.at.z,
						)}
					</span>
					<TextArea
						aria-label={t("noteLabel")}
						// Opened by a tap on the part, to write in.
						autoFocus
						// A note moved to another spot is opened by a tap too.
						key={`${writing} ${note.spot.at.x} ${note.spot.at.y} ${note.spot.at.z}`}
						maxLength={4000}
						onKeyDown={(event) => {
							if (!isEnter(event)) return;
							event.preventDefault();
							if (!sending) keep();
						}}
						onValueChange={write}
						placeholder={t("notePlaceholder")}
						readOnly={sending}
						value={note.text}
					/>
					<div className={styles.noteActions}>
						<Button density="compact" disabled={sending} hierarchy="tertiary" onClick={takeBack}>
							{t("takeBack")}
						</Button>
						<span className={styles.gap} />
						<Button density="compact" disabled={sending} hierarchy="secondary" onClick={keep}>
							{t("keepNote")}
						</Button>
						{sendAll}
					</div>
				</>
			)}
			<ErrorLine text={error} />
		</section>
	);
}

/** Whether `event` is the Enter that keeps a note: not one with Shift, nor one that ends a word being composed. */
function isEnter(event: KeyboardEvent): boolean {
	return event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing;
}
