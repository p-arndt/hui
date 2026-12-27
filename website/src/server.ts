import { render } from "svelte/server";
import Site from "./Site.svelte";

export const page = () => render(Site);
