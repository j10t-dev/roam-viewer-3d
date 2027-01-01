/** How far a press may wander and still be a tap, in pixels: a finger rolls more than a mouse. */
const TAP_WANDERS = { mouse: 4, other: 10 };

/**
 * Calls `onTap` with where `canvas` was tapped: pressed, held in one place and let go, by one finger or the main button. A drag
 * or a pinch, which turn and zoom the part, are no taps. Told at the click, the last a browser does for a tap, so that
 * what `onTap` opens keeps the focus. Answers what stops it.
 */
export function followTaps(canvas: HTMLCanvasElement, onTap: (at: PointerEvent) => void): () => void {
	const down = new Set<number>();
	let pressed: PointerEvent | undefined;
	let tapped: PointerEvent | undefined;
	const press = (event: PointerEvent): void => {
		down.add(event.pointerId);
		pressed = down.size === 1 && event.button === 0 ? event : undefined;
		tapped = undefined;
	};
	// Anywhere on its way, not only at its end: a part can be turned round and back in one drag.
	const move = (event: PointerEvent): void => {
		if (pressed?.pointerId !== event.pointerId) return;
		const wandered = Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY);
		if (wandered > (event.pointerType === "mouse" ? TAP_WANDERS.mouse : TAP_WANDERS.other)) pressed = undefined;
	};
	const release = (event: PointerEvent): void => {
		move(event);
		down.delete(event.pointerId);
		if (event.type === "pointerup" && pressed?.pointerId === event.pointerId) tapped = event;
		pressed = undefined;
	};
	const click = (): void => {
		if (tapped !== undefined) onTap(tapped);
		tapped = undefined;
	};
	const stop = new AbortController();
	const { signal } = stop;
	canvas.addEventListener("pointerdown", press, { signal });
	canvas.addEventListener("pointermove", move, { signal });
	canvas.addEventListener("pointerup", release, { signal });
	canvas.addEventListener("pointercancel", release, { signal });
	canvas.addEventListener("click", click, { signal });
	return () => stop.abort();
}
