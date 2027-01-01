// The cursor of a person who writes in the chat while the 3D view comes to the front: Roam moves it along with the tab.

/** The field that holds the cursor now, also inside Roam's own text editor, which draws in a shadow root. */
export function cursorNow(): Element | null {
	let field = document.activeElement;
	while (field?.shadowRoot?.activeElement) field = field.shadowRoot.activeElement;
	return field;
}

/** Puts the cursor back into `field` if it is still where Roam moved it: on what the 3D view is in. */
export function putCursorBack(field: Element | null): void {
	const isWithView = document.activeElement?.querySelector("[data-viewer-3d]") != null;
	if (isWithView && field instanceof HTMLElement && field.checkVisibility()) field.focus({ preventScroll: true });
}
