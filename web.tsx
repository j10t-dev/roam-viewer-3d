import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ShapesIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { canvasReader } from "j10t-page-drawing/contract.web";
import { bringsForward } from "./bring-forward.tsx";
import { PartView, ViewKind } from "./contract.ts";
import { PartReader } from "./drawn-parts.ts";
import { messages } from "./messages.ts";
import { PartPane } from "./part-view.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(SessionParts, [bringsForward]);
	canvasReader(self, PartReader);
	thingPage(self, ViewKind, {
		title: messages.message("kindTitle"),
		icon: ShapesIcon,
		views: [
			{
				id: PartView,
				title: messages.message("view"),
				area: "main",
				component: PartPane,
				read: ["shown"],
				// The angle a part was turned to stays while another tab is in front.
				keepMounted: true,
			},
		],
	});
});
