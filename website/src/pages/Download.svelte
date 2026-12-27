<script lang="ts">
  import { onMount } from "svelte";
  import Copy from "../lib/Copy.svelte";
  import { hop } from "../lib/Rabbit.svelte";
  import { PLATFORMS, RELEASES, REPO, detectOs, fileOf, sizeOf, version, type Os } from "../lib/release";

  let os = $state<Os | null>(null);
  onMount(() => (os = detectOs()));
  /** The visitor's own system comes first. */
  const order = $derived([...PLATFORMS].sort((a, b) => Number(b.os === os) - Number(a.os === os)));
  const fileName = (url: string) => (version ? url.split("/").pop() : "Latest release");
</script>

<div class="download">
  <h1>Download{version ? ` hui ${version}` : ""}</h1>
  <p>Take the file, or paste the command, which also installs it. After that hui updates itself.</p>

  {#each order as p (p.os)}
    <section>
      <div class="file">
        <h2>{p.name}</h2>
        <p>{p.needs}</p>
        <a class={{ go: p.os === (os ?? order[0].os) }} href={fileOf(p.os)} onclick={hop}><code>{fileName(fileOf(p.os))}</code></a>
        <small>{sizeOf(p.os)}</small>
      </div>
      <div class="command">
        {#if p.packages}<Copy text={p.packages} label="Copy the packages command" />{/if}
        <Copy text={p.command} label="Copy the {p.shell} command" />
        <p>{p.note}</p>
      </div>
    </section>
  {/each}

  <h2 class="first">The first start</h2>
  <p>If you use hop, your hosts are already in the list. If not, import <code>~/.ssh/config</code> or add one. <kbd>Enter</kbd> opens a shell, <kbd>Ctrl+Shift+E</kbd> the files of the folder you are in. Click a file, change it, <kbd>Ctrl+S</kbd>. <kbd>Esc</kbd> <kbd>Esc</kbd> takes you back to the hosts.</p>
  <p class="more"><a href="{REPO}#readme">Full guide</a><a href={RELEASES}>All files and checksums</a><a href="{REPO}#build-from-source">Build from source</a></p>
</div>

<style>
  .download {
    max-width: 1000px;
    padding: 26px clamp(18px, 4cqw, 56px) 56px;
  }
  h1 {
    font-size: 30px;
    font-weight: 650;
    letter-spacing: -0.025em;
  }
  section {
    display: grid;
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1fr);
    gap: 18px 48px;
    margin-top: 26px;
    padding-top: 24px;
    border-top: 1px solid var(--color-rule);
  }
  h2 {
    font-size: 20px;
    font-weight: 600;
  }
  .file p,
  .command p,
  small {
    color: var(--color-ink-2);
    font-size: 15px;
  }
  .file a {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    margin: 12px 12px 0 0;
    overflow-wrap: anywhere;
  }
  small {
    white-space: nowrap;
  }
  .file a:not(.go) {
    min-height: 44px;
  }
  .file code {
    font-size: 14.5px;
  }
  .command {
    display: grid;
    align-content: start;
    gap: 10px;
  }
  .first {
    margin-top: 44px;
    padding-top: 24px;
    border-top: 1px solid var(--color-rule);
  }
  .first + p {
    max-width: 68ch;
    margin-top: 6px;
    line-height: 1.75;
  }
  .more {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 24px;
    margin-top: 18px;
  }
  @container (max-width: 760px) {
    section {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
