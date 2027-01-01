// The sheet a person chooses a part file in: a machine, then Roam's own file picker on it.

import { Text } from "@earendil-works/elanor-react";
import { type Context, parentPath, type SessionId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ErrorLine, PickRow, RowList, SheetFrame, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { FilePicker } from "@earendil-works/pi-roam/v1/web/files";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, useState } from "react";
import type { FileOnMachine } from "./contract.ts";
import { messages } from "./messages.ts";

/**
 * Chooses a file, starting beside the one `shown`, else where `session` works. `onChoose` takes the choice; the sheet
 * closes once it did, and stays with its refusal otherwise.
 */
export function FileChooser({
	session,
	shown,
	onClose,
	onChoose,
}: {
	readonly session: SessionId;
	readonly shown: FileOnMachine | undefined;
	readonly onClose: () => void;
	readonly onChoose: (file: FileOnMachine, context: Context) => Promise<unknown>;
}): ReactNode {
	const { t } = useMessages(messages);
	const action = useAction();
	const machines = useMachines(session);
	const works = useConversationLocation(session, undefined);
	const [picked, setPicked] = useState<MachineId>();
	if (machines.kind === "loading" || works.kind === "loading") return null;

	const rows = machines.kind === "ready" ? machines.rows : [];
	const places = [
		...(shown === undefined ? [] : [{ machine: shown.machine, folder: parentPath(shown.path) }]),
		...(works.kind === "ready" && works.chosen !== null ? [works.chosen] : []),
	].filter((place) => machines.kind !== "ready" || rows.some((row) => row.machine === place.machine));
	const machine = picked ?? places[0]?.machine ?? rows[0]?.machine;
	const start = places.find((place) => place.machine === machine)?.folder;
	const choose = async (path: string): Promise<void> => {
		if (machine === undefined) return;
		const chosen = await action.run((context) => onChoose({ machine, path }, context));
		if (chosen.kind === "done") onClose();
	};
	return (
		<SheetFrame onClose={onClose} title={t("chooseTitle")}>
			{rows.length < 2 ? null : (
				<RowList>
					<PickRow
						label={t("machine")}
						onPick={setPicked}
						options={rows.map((row) => ({ value: row.machine, label: row.name }))}
						presentation="dropdown"
						value={machine ?? ""}
					/>
				</RowList>
			)}
			<ErrorLine text={action.error} />
			{machine === undefined ? (
				<Text>{t("noMachine")}</Text>
			) : (
				<FilePicker
					frame="inline"
					key={machine}
					machine={machine}
					onClose={onClose}
					onPick={(path) => void choose(path)}
					workspace={session}
					{...(start === undefined ? {} : { start })}
				/>
			)}
		</SheetFrame>
	);
}
