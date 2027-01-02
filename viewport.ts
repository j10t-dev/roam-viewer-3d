// Draws one part on a 10 mm grid, Z up, with its notes, and lets people turn it and tap it. It draws only when something
// changed.

import {
	type Box3,
	type BufferGeometry,
	DirectionalLight,
	EdgesGeometry,
	GridHelper,
	Group,
	HemisphereLight,
	LineBasicMaterial,
	LineSegments,
	Material,
	Matrix3,
	Matrix4,
	Mesh,
	MeshStandardMaterial,
	type Object3D,
	PerspectiveCamera,
	Raycaster,
	Scene,
	Vector2,
	Vector3,
	WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { changesOf, unchangedMaterial } from "./changes.ts";
import type { Part } from "./part.ts";
import { meshesOf } from "./part-bodies.ts";
import { type Paint, PLASTIC } from "./part-colours.ts";
import { DOT, freeDot, numberedDot } from "./part-marks.ts";
import { NOTES_PER_PICTURE, type PartNote, type Point, type Spot } from "./part-notes.ts";
import { followTaps } from "./part-taps.ts";
import type { PartSeen } from "./seen-part.ts";

/** What was tapped: the dot of a note, by its place among those marked, or a free spot on the part. */
export type Tap = { readonly note: number } | { readonly spot: Spot };

/** A canvas that draws a part. */
export type Viewport = {
	/**
	 * Draws `part` in place of the one before, and with `old` what changed since that version. The first is framed; later
	 * ones keep the angle and zoom.
	 */
	show(part: Part, old?: Part): void;
	/** Frames the part again, with the old one if that is laid over it, seen from its front left. */
	resetView(): void;
	/** Marks where `notes` are with numbered dots, the one being written darker. */
	markNotes(notes: readonly PartNote[], writing: number | undefined): void;
	/** JPEG pictures of `notes`, `NOTES_PER_PICTURE` on each, every one as its writer saw it. */
	picturesOf(notes: readonly PartNote[]): Promise<Blob[]>;
	/** The part as it shows now, to ask later what of it lies where; nothing before there is one. */
	seen(): PartSeen | undefined;
	/** Frees what it holds on the graphics card. */
	dispose(): void;
};

/** Above this many triangles in a part, the outline of its edges is left out: finding them would hold up the page. */
const LARGEST_OUTLINED = 150_000;
const OUTLINE = 0x1f1206;
/** Seen on a light and on a dark page. */
const GRID = 0x80868f;

/**
 * Draws on `canvas`, which its page sizes, and tells `onTap` what is tapped. Throws where the browser has no WebGL.
 */
export function openViewport(canvas: HTMLCanvasElement, onTap: (tap: Tap) => void): Viewport {
	const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true });
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	const camera = new PerspectiveCamera(32);
	camera.up.set(0, 0, 1);
	const light = new DirectionalLight(0xffffff, 2.1);
	light.position.set(-0.6, 0.9, 1);
	camera.add(light);
	const scene = new Scene().add(new HemisphereLight(0xffffff, 0x8a8f99, 1.5), camera);
	const controls = new OrbitControls(camera, canvas);
	const draw = (): void => renderer.render(scene, camera);
	controls.addEventListener("change", draw);
	// The browser may take the graphics card away, most of all on a phone, and gives back an empty canvas.
	canvas.addEventListener("webglcontextrestored", draw);
	let shown:
		| {
				readonly part: Part;
				readonly old: Part | undefined;
				readonly drawing: Object3D;
				readonly standing: Group;
				readonly space: Box3;
		  }
		| undefined;
	let dots: Group[] = [];
	let marked: { readonly notes: readonly PartNote[]; readonly writing: number | undefined } = {
		notes: [],
		writing: undefined,
	};

	const resetView = (): void => {
		if (shown === undefined) return;
		const radius = shown.space.getSize(new Vector3()).length() / 2;
		const narrowest = Math.min(1, camera.aspect);
		const distance = (1.1 * radius) / Math.sin((camera.fov / 2) * (Math.PI / 180)) / narrowest;
		shown.space.getCenter(controls.target);
		camera.position.set(-0.55, -1, 0.62).setLength(distance).add(controls.target);
		camera.near = radius / 100;
		camera.far = distance * 20;
		camera.updateProjectionMatrix();
		controls.update();
		draw();
	};

	const fitCanvas = (): boolean => {
		const { clientWidth, clientHeight } = canvas;
		if (clientWidth === 0 || clientHeight === 0) return false;
		renderer.setSize(clientWidth, clientHeight, false);
		for (const dot of dots) sizeDot(dot, clientHeight);
		camera.aspect = clientWidth / clientHeight;
		camera.updateProjectionMatrix();
		return true;
	};
	let framed = false;
	const fitAndDraw = (): void => {
		if (!fitCanvas()) return;
		if (framed || shown === undefined) draw();
		else {
			framed = true;
			resetView();
		}
	};
	const resized = new ResizeObserver(fitAndDraw);
	resized.observe(canvas);

	/** A dot as wide on a picture `height` pixels high as on any other, however far the camera is zoomed in. */
	const sizeDot = (dot: Group, height: number): void => {
		const size = (DOT * 2 * Math.tan((camera.fov / 2) * (Math.PI / 180))) / height / camera.zoom;
		for (const sprite of dot.children) sprite.scale.setScalar(size);
	};
	const placeDots = (): void => {
		for (const dot of dots) {
			scene.remove(dot);
			freeDot(dot);
		}
		dots = [];
		if (shown === undefined) return;
		const { standing, part } = shown;
		// Just off the surface, so that the part covers little of the dot. What it covers shows faintly.
		const off = Math.hypot(part.width, part.depth, part.height) * 0.01;
		dots = marked.notes.map(({ spot }, index) => {
			const dot = numberedDot(index + 1, { writing: index === marked.writing });
			standing.localToWorld(dot.position.copy(spot.at)).addScaledVector(new Vector3().copy(spot.facing), off);
			sizeDot(dot, canvas.clientHeight || 1);
			return dot;
		});
		if (dots.length > 0) scene.add(...dots);
	};

	const stopTaps = followTaps(canvas, (event) => {
		if (shown === undefined) return;
		const { standing } = shown;
		const box = canvas.getBoundingClientRect();
		const near = (dot: Group): number => {
			const { x, y } = dot.position.clone().project(camera);
			const left = box.left + ((x + 1) / 2) * box.width;
			const top = box.top + ((1 - y) / 2) * box.height;
			return Math.hypot(event.clientX - left, event.clientY - top);
		};
		const note = dots.findIndex((dot) => near(dot) <= DOT / 2 + (event.pointerType === "mouse" ? 0 : 8));
		if (note !== -1) return onTap({ note });

		const ray = new Raycaster();
		const across = ((event.clientX - box.left) / box.width) * 2 - 1;
		const up = 1 - ((event.clientY - box.top) / box.height) * 2;
		ray.setFromCamera(new Vector2(across, up), camera);
		const [hit] = ray.intersectObjects(standing.children, false);
		if (hit?.face == null) return;
		const inFile = (point: Vector3): Point => pointOf(standing.worldToLocal(point.clone()));
		onTap({
			spot: {
				at: inFile(hit.point),
				facing: pointOf(facingOf(hit.face.normal, hit.object)),
				seenFrom: {
					eye: inFile(camera.position),
					target: inFile(controls.target),
					aspect: camera.aspect,
				},
			},
		});
	});

	/** Draws `note`, number `number`, as its writer saw it, into `tile` of `sheet`. */
	const drawTile = (
		sheet: CanvasRenderingContext2D,
		{ spot: { seenFrom } }: PartNote,
		dot: Group,
		{ left, top }: { readonly left: number; readonly top: number },
	): void => {
		if (shown === undefined) return;
		renderer.setSize(TILE.width, TILE.height, false);
		shown.standing.localToWorld(camera.position.copy(seenFrom.eye));
		camera.lookAt(shown.standing.localToWorld(new Vector3().copy(seenFrom.target)));
		camera.aspect = TILE.width / TILE.height;
		// A narrow pane shows the part small, with room above and below it that a picture can do without.
		camera.zoom = 1 / Math.min(1, seenFrom.aspect);
		camera.updateProjectionMatrix();
		camera.updateMatrixWorld();
		const { x, y } = dot.position.clone().project(camera);
		camera.zoom *= Math.min(1, DOT_WITHIN / Math.max(Math.abs(x), Math.abs(y)));
		camera.updateProjectionMatrix();
		sizeDot(dot, TILE.height);
		dot.visible = true;
		draw();
		dot.visible = false;
		sheet.drawImage(canvas, left, top, TILE.width, TILE.height);
	};

	return {
		markNotes(notes, writing) {
			marked = { notes, writing };
			placeDots();
			draw();
		},
		async picturesOf(notes) {
			const before = { marked, ratio: renderer.getPixelRatio(), position: camera.position.clone() };
			const sheets: HTMLCanvasElement[] = [];
			try {
				marked = { notes, writing: undefined };
				placeDots();
				for (const dot of dots) dot.visible = false;
				renderer.setPixelRatio(1);
				for (let first = 0; first < notes.length; first += NOTES_PER_PICTURE) {
					const tiles = notes.slice(first, first + NOTES_PER_PICTURE);
					const sheet = document.createElement("canvas");
					const columns = Math.min(tiles.length, 2);
					sheet.width = TILE.width * columns;
					sheet.height = TILE.height * Math.ceil(tiles.length / columns);
					const brush = sheet.getContext("2d");
					if (brush === null) throw new Error(NO_PICTURE);
					brush.fillStyle = "#fff";
					brush.fillRect(0, 0, sheet.width, sheet.height);
					tiles.forEach((note, index) => {
						const dot = dots[first + index];
						const left = (index % columns) * TILE.width;
						const top = Math.floor(index / columns) * TILE.height;
						if (dot !== undefined) drawTile(brush, note, dot, { left, top });
					});
					sheets.push(sheet);
				}
			} finally {
				// Back to what the person sees, before the browser shows a frame.
				marked = before.marked;
				placeDots();
				renderer.setPixelRatio(before.ratio);
				camera.position.copy(before.position);
				camera.lookAt(controls.target);
				camera.zoom = 1;
				fitAndDraw();
			}
			return Promise.all(sheets.map(jpegOf));
		},
		seen() {
			if (shown === undefined) return undefined;
			camera.updateMatrixWorld();
			const toCanvas = new Matrix4()
				.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
				.multiply(shown.standing.matrixWorld);
			const { left, top, width, height } = canvas.getBoundingClientRect();
			return { part: shown.part, old: shown.old, canvas: { left, top, width, height }, toCanvas };
		},
		show(part, old) {
			if (shown !== undefined) {
				scene.remove(shown.drawing);
				free(shown.drawing);
			}
			const { drawing, standing } = drawingOf(part, old);
			scene.add(drawing);
			drawing.updateMatrixWorld();
			const space = part.box
				.clone()
				.union(old?.box ?? part.box)
				.translate(standing.position);
			shown = { part, old, drawing, standing, space };
			placeDots();
			fitAndDraw();
		},
		resetView,
		dispose() {
			resized.disconnect();
			stopTaps();
			for (const dot of dots) freeDot(dot);
			canvas.removeEventListener("webglcontextrestored", draw);
			controls.dispose();
			if (shown !== undefined) free(shown.drawing);
			renderer.dispose();
		},
	};
}

/** How large one note is drawn in a picture, in pixels. */
const TILE = { width: 720, height: 540 };
/** How far from the middle of its picture a dot may be: 1 is the edge. */
const DOT_WITHIN = 0.85;
const NO_PICTURE = "The picture could not be made.";

function jpegOf(sheet: HTMLCanvasElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		sheet.toBlob((blob) => (blob === null ? reject(new Error(NO_PICTURE)) : resolve(blob)), "image/jpeg", 0.85);
	});
}

/** Which way a side of `piece` faces, one long: \`normal\` is its direction in the piece's own axes, before any stretching. */
export function facingOf(normal: Vector3, piece: Object3D): Vector3 {
	return normal.clone().applyNormalMatrix(new Matrix3().getNormalMatrix(piece.matrixWorld));
}

function pointOf({ x, y, z }: Vector3): Point {
	return { x, y, z };
}

/** `part` standing in the middle of the grid, its edges outlined, with what changed since `old`, and the part alone in it. */
function drawingOf(part: Part, old: Part | undefined): { readonly drawing: Object3D; readonly standing: Group } {
	const { box, width, depth } = part;
	// What changed has colours of its own, which the part's give way to.
	const unchanged = old === undefined ? undefined : unchangedMaterial();
	const outline = new LineBasicMaterial({ color: OUTLINE, transparent: true, opacity: 0.55 });
	const pieces = piecesOf(part);
	const outlined = pieces.reduce((sum, { geometry }) => sum + trianglesIn(geometry), 0) <= LARGEST_OUTLINED;
	// Drawn through meshes of its own, so that the part itself stays as it was read.
	const standing = new Group().add(
		...pieces.map((mesh) => {
			const { geometry, matrixWorld } = mesh;
			const piece = new Mesh(geometry, unchanged ?? plasticOf(part.paints.get(mesh)));
			piece.applyMatrix4(matrixWorld);
			if (outlined) piece.add(new LineSegments(new EdgesGeometry(geometry, 28), outline));
			return piece;
		}),
	);
	standing.position.set(-(box.min.x + width / 2), -(box.min.y + depth / 2), -box.min.z);

	const across = Math.ceil((Math.max(width, depth) * 1.35) / 20) * 20;
	const grid = new GridHelper(across, across / 10, GRID, GRID);
	grid.material = new LineBasicMaterial({ color: GRID, transparent: true, opacity: 0.45 });
	grid.rotation.x = Math.PI / 2;
	// Just below the part, so that its underside and the grid don't flicker through each other.
	grid.position.z = -0.05;
	const drawing = new Group().add(standing, grid);
	if (old !== undefined) {
		const changes = changesOf(pieces, piecesOf(old));
		changes.position.copy(standing.position);
		drawing.add(changes);
	}
	return { drawing, standing };
}

/** A part's meshes, each with where it is in the part's file. */
function piecesOf({ model }: Part): Mesh[] {
	model.updateWorldMatrix(false, true);
	return meshesOf(model);
}

function plasticOf(paint: Paint | undefined): Material {
	const colour = paint === "corners" ? { vertexColors: true } : { color: paint ?? PLASTIC };
	return new MeshStandardMaterial({ ...colour, roughness: 0.62, flatShading: true });
}

function trianglesIn({ index, attributes }: BufferGeometry): number {
	return (index?.count ?? attributes.position?.count ?? 0) / 3;
}

function free(drawing: Object3D): void {
	drawing.traverse((node) => {
		if (!(node instanceof Mesh || node instanceof LineSegments)) return;
		node.geometry.dispose();
		for (const material of [node.material].flat()) if (material instanceof Material) material.dispose();
	});
}
