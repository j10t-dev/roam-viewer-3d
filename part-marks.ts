// The numbered dots that show where on a part its notes are.

import { CanvasTexture, Group, Sprite, SpriteMaterial, SRGBColorSpace } from "three";

/** How wide a dot is on the screen, in pixels. */
export const DOT = 26;

const INK = "#1f6feb";
const WRITING_INK = "#0b3d91";

/**
 * A dot numbered `number`. The same size at any distance, which its scale decides. Behind the part it shows faintly, so
 * that a note is never lost.
 */
export function numberedDot(number: number, { writing }: { readonly writing: boolean }): Group {
	const map = new CanvasTexture(dotPicture(number, writing ? WRITING_INK : INK));
	map.colorSpace = SRGBColorSpace;
	const seen = new Sprite(new SpriteMaterial({ map, sizeAttenuation: false, alphaTest: 0.01 }));
	const hidden = new Sprite(new SpriteMaterial({ map, sizeAttenuation: false, depthTest: false, opacity: 0.35 }));
	// Before the old version that may be laid over the part, so that its colour only tints the dot.
	seen.renderOrder = 0.5;
	hidden.renderOrder = 3;
	return new Group().add(hidden, seen);
}

/** Frees what `dot` holds on the graphics card. */
export function freeDot(dot: Group): void {
	for (const sprite of dot.children) {
		if (!(sprite instanceof Sprite)) continue;
		sprite.material.map?.dispose();
		sprite.material.dispose();
	}
}

function dotPicture(number: number, ink: string): HTMLCanvasElement {
	const SIZE = 96;
	const picture = document.createElement("canvas");
	picture.width = SIZE;
	picture.height = SIZE;
	const brush = picture.getContext("2d");
	if (brush === null) return picture;
	brush.beginPath();
	brush.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 5, 0, 2 * Math.PI);
	brush.fillStyle = ink;
	brush.fill();
	brush.lineWidth = 7;
	brush.strokeStyle = "#fff";
	brush.stroke();
	brush.fillStyle = "#fff";
	brush.font = `bold ${number > 9 ? 44 : 54}px system-ui, sans-serif`;
	brush.textAlign = "center";
	brush.textBaseline = "middle";
	brush.fillText(String(number), SIZE / 2, SIZE / 2 + 3);
	return picture;
}
