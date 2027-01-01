// Draws one part on a 10 mm grid, Z up, and lets people turn it. It draws only when something changed.

import {
	type BufferGeometry,
	DirectionalLight,
	EdgesGeometry,
	GridHelper,
	Group,
	HemisphereLight,
	LineBasicMaterial,
	LineSegments,
	Material,
	Mesh,
	MeshStandardMaterial,
	type Object3D,
	PerspectiveCamera,
	Scene,
	WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Part } from "./part.ts";

/** A canvas that draws a part. */
export type Viewport = {
	/** Draws `part` in place of the one before. The first is framed; later ones keep the angle and zoom. */
	show(part: Part): void;
	/** Frames the part again, seen from its front left. */
	resetView(): void;
	/** Frees what it holds on the graphics card. */
	dispose(): void;
};

/** Above this many triangles in a part, the outline of its edges is left out: finding them would hold up the page. */
const LARGEST_OUTLINED = 150_000;
const PLASTIC = 0xe8863a;
const OUTLINE = 0x1f1206;
/** Seen on a light and on a dark page. */
const GRID = 0x80868f;

/** Draws on `canvas`, which its page sizes. Throws where the browser has no WebGL. */
export function openViewport(canvas: HTMLCanvasElement): Viewport {
	const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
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
	let shown: { readonly part: Part; readonly drawing: Object3D } | undefined;

	const resetView = (): void => {
		if (shown === undefined) return;
		const { width, depth, height } = shown.part;
		const radius = Math.hypot(width, depth, height) / 2;
		const narrowest = Math.min(1, camera.aspect);
		const distance = (1.1 * radius) / Math.sin((camera.fov / 2) * (Math.PI / 180)) / narrowest;
		controls.target.set(0, 0, height / 2);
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

	return {
		show(part) {
			if (shown !== undefined) {
				scene.remove(shown.drawing);
				free(shown.drawing);
			}
			const drawing = drawingOf(part);
			scene.add(drawing);
			shown = { part, drawing };
			fitAndDraw();
		},
		resetView,
		dispose() {
			resized.disconnect();
			canvas.removeEventListener("webglcontextrestored", draw);
			controls.dispose();
			if (shown !== undefined) free(shown.drawing);
			renderer.dispose();
		},
	};
}

/** `part` standing in the middle of the grid, its edges outlined. */
function drawingOf({ model, box, width, depth }: Part): Object3D {
	const plastic = new MeshStandardMaterial({ color: PLASTIC, roughness: 0.62, flatShading: true });
	const outline = new LineBasicMaterial({ color: OUTLINE, transparent: true, opacity: 0.55 });
	const pieces: Mesh[] = [];
	model.updateWorldMatrix(false, true);
	model.traverse((node) => {
		if (node instanceof Mesh) pieces.push(node);
	});
	const outlined = pieces.reduce((sum, { geometry }) => sum + trianglesIn(geometry), 0) <= LARGEST_OUTLINED;
	// Drawn through meshes of its own, so that the part itself stays as it was read.
	const standing = new Group().add(
		...pieces.map(({ geometry, matrixWorld }) => {
			const piece = new Mesh(geometry, plastic);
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
	return new Group().add(standing, grid);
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
