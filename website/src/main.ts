import "@fontsource-variable/host-grotesk";
import "@fontsource/atkinson-hyperlegible-mono/400.css";
import "@fontsource/atkinson-hyperlegible-mono/500.css";
import "../../frontend/src/styles/tokens.css";
import "./site.css";
import { hydrate, mount } from "svelte";
import Site from "./Site.svelte";

const target = document.getElementById("app")!;
// The dev server sends the page empty; a build has it rendered already.
if (target.firstElementChild) hydrate(Site, { target });
else mount(Site, { target });
