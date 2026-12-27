<script lang="ts">
  import { hop } from "../lib/Rabbit.svelte";
  import { REPO } from "../lib/release";
  import rabbit from "../rabbit.webp";
</script>

<footer data-clear>
  <div class="wrap">
    <button type="button" aria-label="Let the rabbit run" onclick={hop}><img src={rabbit} alt="" width="190" height="157" /></button>
    <p class="big">“Im Hui” is German<br />for “in no time”.</p>
    <nav aria-label="Footer">
      <a href={REPO}>GitHub</a>
      <a href="{REPO}/blob/main/CHANGELOG.md">Changelog</a>
      <a href="{REPO}/issues">Report a problem</a>
      <a href="{REPO}/blob/main/LICENSE">MIT license</a>
    </nav>
  </div>
</footer>

<style>
  footer {
    display: grid;
    align-items: end;
    min-height: 78svh;
    padding: 120px 0 44px;
  }
  button {
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }
  img {
    display: block;
    height: auto;
    filter: drop-shadow(0 20px 24px rgb(0 0 0 / 0.45));
    transition: transform 500ms var(--spring);
  }
  button:hover img {
    transform: translate(12px, -16px) rotate(-7deg);
  }
  .big {
    margin: 26px 0 60px;
    font-size: clamp(28px, 4vw, 48px);
    font-weight: 650;
    letter-spacing: -0.035em;
    line-height: 1.1;
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 28px;
    font-size: 15px;
  }
  a {
    color: var(--color-ink-2);
    text-decoration: none;
  }
  a:hover {
    color: var(--color-ink);
    text-decoration: underline;
    text-underline-offset: 4px;
  }
</style>
