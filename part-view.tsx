// The 3D view's pane: the part of the chosen file, which people turn, and the choice of another file.

import { Button, Text } from "@earendil-works/elanor-react";
import { lastName, parentPath, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	FolderOpenIcon,
	RestartAltIcon,
	type ThingViewProps,
	useMessages,
	usePageSlot,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import * as Option from "effect/Option";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { InFront } from "./bring-forward.tsx";
import type { FileOnMachine, ViewId, ViewKind } from "./contract.ts";
import { FileChooser } from "./file-chooser.tsx";
import { type FollowedPart, LARGEST_FILE } from "./followed-part.ts";
import { messages } from "./messages.ts";
import { NotesPanel } from "./notes-panel.tsx";
import type { Part } from "./part.ts";
import { type PartFormat, partFormat } from "./part-format.ts";
import type { PartNote } from "./part-notes.ts";
import styles from "./part-view.module.css";
import { useFollowedPart } from "./use-followed-part.ts";
import { usePageVisible } from "./use-page-visible.ts";
import { usePartNotes } from "./use-part-notes.ts";
import { openViewport, type Tap, type Viewport } from "./viewport.ts";

const CHOOSER = "chooser";

export function PartPane({ held, thing, workspace }: ThingViewProps<typeof ViewKind, readonly ["shown"]>): ReactNode {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const paneShown = usePaneShown();
	const [, setInFront] = usePageSlot(InFront, thing);
	useEffect(() => {
		setInFront(paneShown);
		return () => setInFront(false);
	}, [paneShown, setInFront]);
	const { file } = held.data.shown;
	const format = file === undefined ? undefined : partFormat(file.path);
	const write = held.can.write;
	const choose =
		write === undefined ? null : (
			<Button
				density="compact"
				hierarchy="secondary"
				iconStart={<FolderOpenIcon />}
				onClick={() => sheet.open(CHOOSER)}
			>
				{t("chooseFile")}
			</Button>
		);
	return (
		<div className={styles.pane} data-viewer-3d="">
			{file === undefined || format === undefined ? (
				<div className={styles.stage}>
					<div className={styles.note}>
						<Text>{t("empty")}</Text>
						{choose}
					</div>
				</div>
			) : (
				<FollowedFile
					key={`${file.machine} ${file.path}`}
					file={file}
					format={format}
					view={thing}
					workspace={workspace}
					choose={choose}
				/>
			)}
			{write !== undefined && sheet.isOpen(CHOOSER) ? (
				<FileChooser
					session={sessionOf(workspace)}
					shown={file}
					onClose={sheet.close}
					onChoose={(chosen, context) => write.show(chosen, context)}
				/>
			) : null}
		</div>
	);
}

function FollowedFile({
	file,
	format,
	view,
	workspace,
	choose,
}: {
	readonly file: FileOnMachine;
	readonly format: PartFormat;
	readonly view: ViewId;
	readonly workspace: WorkspaceId;
	readonly choose: ReactNode;
}): ReactNode {
	const { t } = useMessages(messages);
	const paneShown = usePaneShown();
	const pageVisible = usePageVisible();
	const followed = useFollowedPart(file, format, { workspace, watched: paneShown && pageVisible });
	const state = useStateText(followed);
	const part = Option.getOrUndefined(followed.part);
	const viewport = useRef<Viewport>(undefined);
	const partNotes = usePartNotes(view, file, workspace);
	const machines = useMachines(workspace);
	const named =
		machines.kind === "ready" ? machines.rows.find((row) => row.machine === file.machine)?.name : undefined;
	const machine = machines.kind === "loading" ? "" : (named ?? file.machine);
	return (
		<>
			<div className={styles.bar}>
				<div className={styles.file}>
					<strong>{lastName(file.path)}</strong>
					<span className={styles.quiet}>{t("where", machine, parentPath(file.path) ?? "")}</span>
				</div>
				{choose}
			</div>
			<div className={styles.stage}>
				{part === undefined ? (
					<output className={styles.note}>
						<Text>{state}</Text>
					</output>
				) : (
					<PartCanvas
						name={lastName(file.path)}
						notes={partNotes?.notes ?? NO_NOTES}
						onTap={(tap) => partNotes?.tap(tap, part.saved)}
						part={part}
						viewport={viewport}
						writing={partNotes?.writing}
					/>
				)}
				{part === undefined || partNotes?.notes.length !== 0 ? null : (
					<span className={`${styles.quiet} ${styles.hint}`}>{t("tapForNote")}</span>
				)}
			</div>
			{part === undefined || partNotes === undefined ? null : (
				<NotesPanel
					onSend={() =>
						void partNotes.send({ path: file.path, machine, saved: part.saved, box: part.box }, async (notes) =>
							viewport.current === undefined ? [] : viewport.current.picturesOf(notes),
						)
					}
					partNotes={partNotes}
				/>
			)}
			{part === undefined ? null : (
				<div className={styles.bar}>
					<output className={`${styles.quiet} ${styles.state}`} data-viewer-3d-state={followed.state._tag}>
						{state}
					</output>
					<span className={styles.quiet}>{t("size", part.width, part.depth, part.height)}</span>
					<Button
						density="compact"
						hierarchy="tertiary"
						iconStart={<RestartAltIcon />}
						onClick={() => viewport.current?.resetView()}
					>
						{t("resetView")}
					</Button>
				</div>
			)}
		</>
	);
}

const NO_NOTES: readonly PartNote[] = [];

/** Draws `part` with its `notes`, giving its caller the `viewport` while it is there. */
function PartCanvas({
	name,
	part,
	notes,
	writing,
	onTap,
	viewport,
}: {
	readonly name: string;
	readonly part: Part;
	readonly notes: readonly PartNote[];
	readonly writing: number | undefined;
	readonly onTap: (tap: Tap) => void;
	readonly viewport: { current: Viewport | undefined };
}): ReactNode {
	const { t } = useMessages(messages);
	const canvas = useRef<HTMLCanvasElement>(null);
	const [drawable, setDrawable] = useState(true);
	const tapped = useEffectEvent(onTap);
	useEffect(() => {
		if (canvas.current === null) return;
		try {
			viewport.current = openViewport(canvas.current, (tap) => tapped(tap));
		} catch {
			// three.js throws only where the browser gives it no WebGL.
			setDrawable(false);
			return;
		}
		return () => {
			viewport.current?.dispose();
			viewport.current = undefined;
		};
	}, [viewport]);
	useEffect(() => viewport.current?.show(part), [part, viewport]);
	useEffect(() => viewport.current?.markNotes(notes, writing), [notes, writing, viewport]);
	return drawable ? (
		<canvas aria-label={t("part", name)} className={styles.canvas} ref={canvas} role="img" />
	) : (
		<div className={styles.note} role="alert">
			<Text>{t("noWebgl")}</Text>
		</div>
	);
}

/** How long a new version is pointed out, in milliseconds. */
const UPDATED_FOR = 4000;

/** How the file stands, in words. */
function useStateText({ state, part }: FollowedPart): string {
	const { t } = useMessages(messages);
	const updated = useJustUpdated(Option.getOrUndefined(part));
	const lastVersion = Option.isSome(part) ? ` ${t("lastVersion")}` : "";
	switch (state._tag) {
		case "Opening":
			return t("opening");
		case "Following":
			return updated ? t("updated") : t("following", state.saved);
		case "TooLarge":
			return t("tooLarge", state.size, LARGEST_FILE) + lastVersion;
		case "Unreadable":
			return t("unreadable", state.reason) + lastVersion;
		case "Unavailable":
			return t("unavailable", state.reason) + lastVersion;
	}
}

/** Whether `part` took the place of another a moment ago. */
function useJustUpdated(part: Part | undefined): boolean {
	const before = useRef(part);
	const [updated, setUpdated] = useState(false);
	useEffect(() => {
		const replaced = before.current !== undefined && before.current !== part;
		before.current = part;
		if (!replaced) return;
		setUpdated(true);
		const timer = setTimeout(() => setUpdated(false), UPDATED_FOR);
		return () => clearTimeout(timer);
	}, [part]);
	return updated;
}
