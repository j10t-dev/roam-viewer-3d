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
import { InFront, LastDrawing } from "./bring-forward.tsx";
import type { FileOnMachine, ViewId, ViewKind } from "./contract.ts";
import { tellWhatIsDrawn } from "./drawn-parts.ts";
import { FileChooser } from "./file-chooser.tsx";
import { isRead } from "./followed-part.ts";
import { messages } from "./messages.ts";
import { NotesElsewhere } from "./notes-elsewhere.tsx";
import { NotesPanel } from "./notes-panel.tsx";
import { OldVersion } from "./old-version.tsx";
import type { Part } from "./part.ts";
import { type PartFormat, partFormat } from "./part-format.ts";
import type { PartNote } from "./part-notes.ts";
import styles from "./part-view.module.css";
import { useFollowedPart } from "./use-followed-part.ts";
import { usePageVisible } from "./use-page-visible.ts";
import { usePartNotes } from "./use-part-notes.ts";
import { useStateText } from "./use-state-text.ts";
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
	const { file, old } = held.data.shown;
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
					old={old}
					view={thing}
					workspace={workspace}
					choose={choose}
					elsewhere={
						write === undefined ? null : (
							<NotesElsewhere
								view={thing}
								shown={file}
								onShow={({ file, old }, context) =>
									write.show({ ...file, ...(old === undefined ? {} : { old }) }, context)
								}
							/>
						)
					}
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
	old,
	view,
	workspace,
	choose,
	elsewhere,
}: {
	readonly file: FileOnMachine;
	readonly format: PartFormat;
	readonly old: FileOnMachine | undefined;
	readonly view: ViewId;
	readonly workspace: WorkspaceId;
	readonly choose: ReactNode;
	/** The line on notes that wait on other files. */
	readonly elsewhere: ReactNode;
}): ReactNode {
	const { t } = useMessages(messages);
	const paneShown = usePaneShown();
	const pageVisible = usePageVisible();
	const followed = useFollowedPart(file, format, { workspace, watched: paneShown && pageVisible });
	const state = useStateText(followed);
	const part = Option.getOrUndefined(followed.part);
	const [canDraw, setCanDraw] = useState<boolean>();
	// Told to an agent that asked: whether the file as last checked is drawn here, or why not.
	const failed = followed.state._tag !== "Following";
	const drawn = !isRead(followed) ? undefined : failed ? false : canDraw;
	const error = drawn !== false ? undefined : failed ? state : t("noWebgl");
	const [, setLastDrawing] = usePageSlot(LastDrawing, view);
	const { checkedAt } = followed;
	const { machine: on, path } = file;
	useEffect(() => {
		if (drawn === undefined) return;
		const why = error === undefined ? {} : { error };
		setLastDrawing({ file: { machine: on, path }, checkedAt, drawn, ...why });
	}, [checkedAt, drawn, error, on, path, setLastDrawing]);
	const oldFormat = old === undefined ? undefined : partFormat(old.path);
	const [laidOver, setLaidOver] = useState<Part>();
	const viewport = useRef<Viewport>(undefined);
	const partNotes = usePartNotes(view, { file, old }, workspace);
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
						onCanDraw={setCanDraw}
						onTap={(tap) => partNotes?.tap(tap, part.saved)}
						old={laidOver}
						part={part}
						viewport={viewport}
						writing={partNotes?.writing}
					/>
				)}
				{part === undefined || partNotes?.notes.length !== 0 ? null : (
					<span className={`${styles.quiet} ${styles.hint}`}>{t("tapForNote")}</span>
				)}
			</div>
			{part === undefined || old === undefined || oldFormat === undefined ? null : (
				<OldVersion
					file={old}
					format={oldFormat}
					key={`${old.machine} ${old.path}`}
					onLaidOver={setLaidOver}
					workspace={workspace}
				/>
			)}
			{part === undefined || partNotes === undefined ? null : (
				<NotesPanel
					onSend={() =>
						void partNotes.send(
							{
								path: file.path,
								machine,
								saved: part.saved,
								box: part.box,
								laidOver: laidOver === undefined ? undefined : old?.path,
							},
							async (notes) => (viewport.current === undefined ? [] : viewport.current.picturesOf(notes)),
						)
					}
					partNotes={partNotes}
				/>
			)}
			{elsewhere}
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

/**
 * Draws `part` with its `notes`, and what changed since `old` if that is given, giving its caller the `viewport` while it
 * is there, and telling `onCanDraw` whether this browser can.
 */
function PartCanvas({
	name,
	part,
	old,
	notes,
	writing,
	onTap,
	onCanDraw,
	viewport,
}: {
	readonly name: string;
	readonly part: Part;
	readonly old: Part | undefined;
	readonly notes: readonly PartNote[];
	readonly writing: number | undefined;
	readonly onTap: (tap: Tap) => void;
	readonly onCanDraw: (canDraw: boolean) => void;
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
			onCanDraw(false);
			return;
		}
		onCanDraw(true);
		const stopTelling = tellWhatIsDrawn(canvas.current, { file: name, seen: () => viewport.current?.seen() });
		return () => {
			stopTelling();
			viewport.current?.dispose();
			viewport.current = undefined;
		};
	}, [name, onCanDraw, viewport]);
	useEffect(() => viewport.current?.show(part, old), [part, old, viewport]);
	useEffect(() => viewport.current?.markNotes(notes, writing), [notes, writing, viewport]);
	return drawable ? (
		<canvas aria-label={t("part", name)} className={styles.canvas} ref={canvas} role="img" />
	) : (
		<div className={styles.note} role="alert">
			<Text>{t("noWebgl")}</Text>
		</div>
	);
}
