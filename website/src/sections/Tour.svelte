<script lang="ts">
  import type { Demo, Kind } from "../demo/demo.svelte";
  import Window from "../demo/Window.svelte";

  let { demo }: { demo: Demo } = $props();

  const VIEWS: { kind: Kind; title: string; text: string }[] = [
    { kind: "shell", title: "Shells in tabs", text: "Real terminals. More shells on a host share its connection, so there is no second login and no second 2FA prompt." },
    { kind: "files", title: "Files you edit in place", text: "A file tree like VS Code's and an editor that saves to the server, atomically and with the permissions kept. Vim mode if you like." },
    { kind: "docker", title: "Docker, if it's there", text: "Compose projects with live logs, trouble first. Restart, update or open a shell inside. Nothing is installed on the server." },
  ];

  function show(kind: Kind): void {
    demo.stop();
    if (!demo.tab) demo.open("prod-web-1", kind);
    else demo.here(kind);
    if (kind === "files") demo.file ??= "docker-compose.yml";
  }
</script>

<section class="wrap" id="demo">
  <div class="stage"><div class="tilt"><Window {demo} /></div></div>
  <div class="views">
    {#each VIEWS as v (v.kind)}
      <button type="button" aria-pressed={demo.tab?.kind === v.kind} onclick={() => show(v.kind)}>
        <strong>{v.title}</strong><span>{v.text}</span>
      </button>
    {/each}
  </div>
  <p class="try">This one is live: click around, type into the shell, press <kbd>Ctrl+O</kbd>. The servers are made up.</p>
</section>

<style>
  .stage {
    perspective: 1800px;
  }
  @media (prefers-reduced-motion: no-preference) {
    @supports (animation-timeline: view()) {
      .tilt {
        transform-origin: 50% 0;
        animation: level linear both;
        animation-timeline: view();
        animation-range: entry 0% entry 95%;
      }
    }
  }
  @keyframes level {
    from {
      transform: rotateX(20deg) scale(0.93);
    }
  }
  .views {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    margin-top: 28px;
  }
  button {
    padding: 18px 20px 20px;
    border: 0;
    border-radius: 18px;
    background: none;
    color: var(--color-ink-2);
    font: inherit;
    font-size: 15.5px;
    line-height: 1.5;
    text-align: left;
    cursor: pointer;
    transition:
      background 300ms,
      box-shadow 300ms;
  }
  button:hover {
    background: var(--color-hover);
  }
  [aria-pressed="true"] {
    background: var(--panel) !important;
    box-shadow: var(--panel-edge);
  }
  strong {
    display: block;
    margin-bottom: 5px;
    color: var(--color-ink);
    font-size: 18px;
    font-weight: 600;
  }
  .try {
    margin-top: 22px;
    padding-inline: 20px;
    color: var(--color-muted);
    font-size: 15px;
  }
  @media (max-width: 760px) {
    .views {
      grid-template-columns: 1fr;
      gap: 4px;
    }
  }
</style>
