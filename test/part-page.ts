// The page of a case, with the other plugin this one tells what its canvases show: on a page where nobody listens, that
// is reported as a fault.

import { collectedByKey, defineFacet } from "@earendil-works/pi-roam/v1";
import {
	type ComponentPage,
	type ComponentPageOptions,
	componentPage,
} from "@earendil-works/pi-roam/v1/testing/component";
import { CanvasReaders } from "j10t-page-drawing/contract.web";

const pageDrawing = defineFacet((host) => {
	host.serve(CanvasReaders, { compose: (table, { report }) => collectedByKey(table, ({ reader }) => reader, report) });
});

export function partPage(options: ComponentPageOptions = {}): Promise<ComponentPage> {
	return componentPage({ ...options, facets: [{ name: "j10t.page-drawing", facet: pageDrawing }] });
}
