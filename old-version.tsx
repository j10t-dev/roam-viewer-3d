// The version before the one shown: a switch that lays it over the part, and what the colours mean.

import { Switch } from "@earendil-works/elanor-react";
import { lastName, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import * as Option from "effect/Option";
import { type ReactNode, useEffect, useId, useState } from "react";
import { CHANGE_COLOURS } from "./changes.ts";
import type { FileOnMachine } from "./contract.ts";
import { messages } from "./messages.ts";
import type { Part } from "./part.ts";
import type { PartFormat } from "./part-format.ts";
import styles from "./part-view.module.css";
import { useFollowedPart } from "./use-followed-part.ts";
import { usePageVisible } from "./use-page-visible.ts";
import { useStateText } from "./use-state-text.ts";

/** The switch for the old version in `file`, read once it is on. Tells `onLaidOver` which part to lay over, if any. */
export function OldVersion({
	file,
	format,
	workspace,
	onLaidOver,
}: {
	readonly file: FileOnMachine;
	readonly format: PartFormat;
	readonly workspace: WorkspaceId;
	readonly onLaidOver: (part: Part | undefined) => void;
}): ReactNode {
	const { t } = useMessages(messages);
	const control = useId();
	const [isOn, setOn] = useState(false);
	const paneShown = usePaneShown();
	const pageVisible = usePageVisible();
	const followed = useFollowedPart(file, format, { workspace, watched: isOn && paneShown && pageVisible });
	const state = useStateText(followed);
	const part = isOn ? Option.getOrUndefined(followed.part) : undefined;
	useEffect(() => {
		onLaidOver(part);
		return () => onLaidOver(undefined);
	}, [part, onLaidOver]);
	return (
		<div className={styles.bar}>
			<label className={styles.switch} htmlFor={control}>
				<Switch.Root checked={isOn} id={control} onCheckedChange={setOn}>
					<Switch.Thumb />
				</Switch.Root>
				{t("showChanges", lastName(file.path))}
			</label>
			{part === undefined ? null : (
				<ul className={styles.colours}>
					{(["added", "taken", "same"] as const).map((change) => (
						<li key={change}>
							<span className={styles.colour} style={{ background: CHANGE_COLOURS[change] }} />
							{t(change)}
						</li>
					))}
				</ul>
			)}
			{isOn && followed.state._tag !== "Following" ? (
				<output className={styles.quiet}>{t("oldVersion", state)}</output>
			) : null}
		</div>
	);
}
