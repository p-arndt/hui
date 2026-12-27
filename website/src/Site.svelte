<script lang="ts">
  import { onMount } from "svelte";
  import Backdrop from "./lib/Backdrop.svelte";
  import { scene } from "./lib/scene.svelte";
  import { Demo } from "./demo/demo.svelte";
  import Nav from "./sections/Nav.svelte";
  import Hero from "./sections/Hero.svelte";
  import Tour from "./sections/Tour.svelte";
  import Backdrops from "./sections/Backdrops.svelte";
  import Features from "./sections/Features.svelte";
  import Keys from "./sections/Keys.svelte";
  import Install from "./sections/Install.svelte";
  import Footer from "./sections/Footer.svelte";
  import Rabbit from "./lib/Rabbit.svelte";

  const demo = new Demo();
  onMount(() => scene.start());
</script>

<Backdrop />
<Nav />
<main>
  <Hero />
  <Tour {demo} />
  <Backdrops />
  <Features />
  <Keys />
  <Install />
</main>
<Footer />
<Rabbit />
