import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ShapesIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { PartView, ViewKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { PartPane } from "./part-view.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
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
