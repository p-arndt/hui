<script lang="ts">
  import Picker from "../lib/Picker.svelte";
  import { ARTS } from "../lib/scene.svelte";
</script>

<section class="band" id="backdrops" data-clear>
  <div class="wrap">
    <h2 class="rise">Pick the view.</h2>
    <p class="lead rise">hui comes with {ARTS.length} backdrops, each drawn for day and night, and the accent colour follows along. Or use a photo of your own. Click one: this page wears them too.</p>
    <div class="grid"><Picker /></div>
  </div>
</section>

<style>
  .grid {
    margin-top: 44px;
  }
</style>
