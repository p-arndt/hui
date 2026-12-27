<script lang="ts">
  import Picker from "../lib/Picker.svelte";
  import { nameOf, scene } from "../lib/scene.svelte";
</script>

<div class="backdrops">
  <h1>{nameOf(scene.art)}, by {scene.dark ? "night" : "day"}</h1>
  <p>
    These come with hui, or you use a photo. The accent colour follows.
    <button type="button" onclick={(e) => scene.toggleDark(e)}>See them by {scene.dark ? "day" : "night"}</button>
  </p>
  <Picker />
</div>

<style>
  .backdrops {
    max-width: 1180px;
    padding: 14px clamp(18px, 4cqw, 38px) 36px;
  }
  h1 {
    font-size: 30px;
    font-weight: 650;
    letter-spacing: -0.025em;
  }
  p {
    margin-bottom: 26px;
  }
  button {
    padding: 0;
    text-decoration: underline;
    text-underline-offset: 4px;
  }
</style>
