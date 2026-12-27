<script lang="ts">
  import { onMount } from "svelte";
  import Download from "@lucide/svelte/icons/download";
  import Copy from "../lib/Copy.svelte";
  import { hop } from "../lib/Rabbit.svelte";
  import { PLATFORMS, RELEASES, REPO, detectOs, fileOf, sizeOf, version, type Os } from "../lib/release";

  let picked = $state<Os>("windows");
  onMount(() => (picked = detectOs() ?? "windows"));
  const p = $derived(PLATFORMS.find((x) => x.os === picked)!);

  const STEPS: [string, string][] = [
    ["Bring your hosts", "Import ~/.ssh/config or add a new host. If you use hop, your hosts are already there."],
    ["Open one", "Arrow keys and Enter, or a double click. Asks for a password or 2FA code if the server does, and stores neither."],
    ["Get its files", "Ctrl+Shift+E opens the files at the directory your shell is in. Click one, change it, Ctrl+S."],
    ["Go on", "Esc twice brings you back to the hosts. Ctrl+Shift+P finds everything by name."],
  ];
</script>

<section class="band" id="install">
  <div class="wrap">
    <h2 class="rise">Get hui.</h2>
    <div class="panel box rise">
      <div class="systems" role="group" aria-label="System" style:--at={PLATFORMS.indexOf(p)}>
        {#each PLATFORMS as x (x.os)}
          <button type="button" aria-pressed={x.os === picked} onclick={() => (picked = x.os)}>{x.name}</button>
        {/each}
      </div>
      {#key p.os}
        <div class="ways">
          <div>
            <h3>Download</h3>
            <p>{p.needs}. Unpack it anywhere you can write, and start it.</p>
            <a class="button" href={fileOf(p.os)} onclick={hop}><Download size={18} />hui{version ? ` ${version}` : ""} for {p.name}</a>
            <small>{sizeOf(p.os)}</small>
          </div>
          <div>
            <h3>Or in one line</h3>
            <p>Downloads, checks and installs it. From then on hui updates itself.</p>
            {#if p.packages}<Copy text={p.packages} label="Copy the packages command" />{/if}
            <Copy text={p.command} label="Copy the {p.shell} command" />
          </div>
          <p class="note">{p.note}</p>
        </div>
      {/key}
    </div>
    <p class="more"><a href={RELEASES}>All files and checksums</a><a href="{REPO}#build-from-source">Build from source</a></p>

    <div id="guide">
      <h2 class="rise">Your first minute.</h2>
      <ol>
        {#each STEPS as [title, text] (title)}
          <li class="rise"><h3>{title}</h3><p>{text}</p></li>
        {/each}
      </ol>
      <p class="more"><a href="{REPO}#readme">The full guide, with every key and setting</a></p>
    </div>
  </div>
</section>

<style>
  .box {
    margin-top: 44px;
    padding: 12px;
  }
  .systems {
    position: relative;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding: 4px;
    border-radius: 14px;
    background: color-mix(in oklab, var(--color-paper) 62%, transparent);
  }
  .systems::before {
    content: "";
    position: absolute;
    inset: 4px auto 4px 4px;
    width: calc((100% - 8px) / 3);
    border-radius: 11px;
    background: var(--color-paper-2);
    box-shadow: var(--shadow-raise);
    transform: translateX(calc(var(--at) * 100%));
    transition: transform 420ms var(--spring);
  }
  .systems button {
    position: relative;
    height: 46px;
    border: 0;
    background: none;
    color: var(--color-ink-2);
    font: 500 16px var(--font-display);
    cursor: pointer;
  }
  .systems [aria-pressed="true"] {
    color: var(--color-ink);
  }
  .ways {
    display: grid;
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1fr);
    gap: 32px 56px;
    padding: 34px 22px 20px;
    animation: swap 380ms var(--ease);
  }
  @keyframes swap {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
  }
  .ways > div {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .ways p,
  li p {
    color: var(--color-ink-2);
    font-size: 16px;
  }
  .ways .button {
    align-self: start;
    margin-top: 8px;
  }
  small {
    color: var(--color-muted);
    font-size: 14px;
  }
  .ways .note {
    grid-column: 1 / -1;
    padding-top: 18px;
    border-top: 1px solid var(--color-rule);
    font-size: 15px;
  }
  .more {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 26px;
    margin: 22px 14px 0;
    font-size: 15px;
  }
  .more a {
    color: var(--color-accent-text);
    text-underline-offset: 4px;
    text-decoration-color: color-mix(in oklab, currentColor 40%, transparent);
  }
  #guide {
    padding-top: clamp(80px, 11vw, 150px);
  }
  ol {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 34px;
    margin: 48px 0 0;
    padding: 0;
    list-style: none;
    counter-reset: step;
  }
  li {
    counter-increment: step;
  }
  li::before {
    content: counter(step);
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    margin-bottom: 18px;
    border-radius: 13px;
    background: var(--panel);
    box-shadow: var(--panel-edge);
    color: var(--color-accent-text);
    font-size: 19px;
    font-weight: 600;
  }
  li p {
    margin-top: 6px;
  }
  @media (max-width: 900px) {
    ol {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 760px) {
    .ways {
      grid-template-columns: minmax(0, 1fr);
      padding-inline: 8px;
    }
  }
  @media (max-width: 480px) {
    ol {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
