import { useSyncExternalStore } from "react";

/** Whether the browser shows this page now: not behind another tab, not with the screen locked. */
export function usePageVisible(): boolean {
	return useSyncExternalStore(onVisibilityChange, () => document.visibilityState === "visible");
}

function onVisibilityChange(changed: () => void): () => void {
	document.addEventListener("visibilitychange", changed);
	return () => document.removeEventListener("visibilitychange", changed);
}
