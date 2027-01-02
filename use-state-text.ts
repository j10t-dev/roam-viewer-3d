import { useMessages } from "@earendil-works/pi-roam/v1/web";
import * as Option from "effect/Option";
import { useEffect, useRef, useState } from "react";
import { type FollowedPart, isRead, LARGEST_FILE } from "./followed-part.ts";
import { messages } from "./messages.ts";
import type { Part } from "./part.ts";

/** How long a new version is pointed out, in milliseconds. */
const UPDATED_FOR = 4000;

/** How the file stands, in words. */
export function useStateText(followed: FollowedPart): string {
	const { state, part } = followed;
	const { t } = useMessages(messages);
	const updated = useJustUpdated(Option.getOrUndefined(part));
	const lastVersion = Option.isSome(part) ? ` ${t("lastVersion")}` : "";
	if (state._tag !== "Opening" && !isRead(followed)) return t("readingNewer") + lastVersion;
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
