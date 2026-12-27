<script lang="ts">
  import type { Demo } from "../demo/demo.svelte";

  let { demo, open }: { demo: Demo; open: (run: () => void) => void } = $props();

  interface Group {
    name: string;
    /** Shows it in the hui on the screen. */
    show?: { label: string; run: () => void };
    items: [name: string, text: string][];
  }
  const GROUPS: Group[] = [
    {
      name: "Shells",
      show: { label: "Open a shell", run: () => demo.open("prod-web-1", "shell") },
      items: [
        ["Tabs and splits", "Several shells on a host share one connection: no second handshake, no second 2FA prompt."],
        ["Find", "Search what the terminal has printed."],
        ["Copy and paste", "Ctrl+C copies a selection and is ^C otherwise. Ctrl+V pastes."],
      ],
    },
    {
      name: "Files",
      show: {
        label: "Edit a file",
        run: () => {
          demo.open("prod-web-1", "files");
          demo.file = "docker-compose.yml";
        },
      },
      items: [
        ["File tree", "Like VS Code's: rename in place, new folder, delete, upload, download."],
        ["Editor", "Highlights YAML, JSON, shell, nginx, Go, Python, SQL and more. Saves on the server in one step and keeps the permissions."],
        ["Save with sudo", "For files only root may write."],
        ["Vim mode", "In the editor and in the lists. Off until you turn it on."],
        ["Your own editor", "Runs vim, nano or hx on the server, in a tab."],
        ["Pictures", "PNG, JPEG, WebP, SVG and others open right there."],
      ],
    },
    {
      name: "Docker",
      show: { label: "See containers", run: () => demo.open("prod-web-1", "docker") },
      items: [
        ["Projects", "Compose projects with ports, CPU and memory. The ones in trouble come first."],
        ["Live logs", "In colour, for one container or the whole project."],
        ["Actions", "Start, stop, restart, pull and update, or a shell inside."],
        ["Ports", "Click one and it opens in your browser, through a tunnel."],
        ["Nothing to install", "It uses the docker command the server already has."],
      ],
    },
    {
      name: "Connections",
      items: [
        ["Reconnects", "After sleep, another Wi-Fi or a reboot, with its shells and tunnels."],
        ["Tunnels", "Local and remote, named, saved with the host, started when it connects."],
        ["Jump hosts", "ProxyJump and ProxyCommand work as in your SSH config."],
        ["SSH config import", "Takes your hosts from ~/.ssh/config."],
        ["2FA and passwords", "Asked when the server asks, never stored."],
        ["Host keys", "An unknown key shows its fingerprint first. A changed one is always an error."],
      ],
    },
    {
      name: "Getting around",
      show: { label: "Open the palette", run: () => (demo.palette = true) },
      items: [
        ["Leader key", "Ctrl+O, then one letter. The same keys as hop, all of them rebindable."],
        ["Command palette", "Every host and action by name."],
        ["From any app", "A system-wide shortcut picks a host. You choose the keys."],
        ["Command line", "hui prod-web-1 opens it from a script or launcher."],
        ["Status bar", "Host, folder, tunnels, latency, and the server's CPU and memory."],
        ["Where you left off", "Tabs and splits can come back on the next start."],
      ],
    },
    {
      name: "Looks",
      items: [
        ["Backdrops", "22 scenes for day and night, or a photo of your own."],
        ["Glass", "Let your desktop show through the window, on Windows and macOS."],
        ["Fonts", "Any monospaced font you have installed."],
      ],
    },
  ];
  let list = $state<HTMLElement>();
</script>

<div class="features">
  <nav aria-label="Features">
    {#each GROUPS as g, i (g.name)}
      <button type="button" onclick={() => list?.children[i].scrollIntoView({ behavior: "smooth", block: "start" })}>{g.name}</button>
    {/each}
  </nav>
  <div bind:this={list}>
    {#each GROUPS as g (g.name)}
      <section>
        <header>
          <h2>{g.name}</h2>
          {#if g.show}<button type="button" onclick={() => open(g.show!.run)}>{g.show.label}</button>{/if}
        </header>
        <dl>
          {#each g.items as [name, text] (name)}<div><dt>{name}</dt><dd>{text}</dd></div>{/each}
        </dl>
      </section>
    {/each}
  </div>
</div>

<style>
  .features {
    display: grid;
    grid-template-columns: 170px minmax(0, 1fr);
    align-items: start;
    padding: 4px 26px 30px 10px;
  }
  nav {
    position: sticky;
    top: 4px;
    display: grid;
    gap: 2px;
    padding-right: 14px;
  }
  nav button {
    padding: 8px 12px;
    border-radius: 8px;
    color: var(--color-ink-2);
    font-weight: 500;
    text-align: left;
  }
  nav button:hover {
    background: var(--color-hover);
    color: var(--color-ink);
  }
  section {
    padding: 8px 0 22px;
    scroll-margin-top: 0;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 40px;
  }
  h2 {
    font-size: 21px;
    font-weight: 650;
    letter-spacing: -0.015em;
  }
  header button {
    padding: 6px 13px;
    border-radius: 8px;
    background: var(--color-hover);
    font-size: 14px;
    font-weight: 500;
  }
  header button:hover {
    background: var(--color-accent-soft);
    color: var(--color-accent-text);
  }
  dl {
    margin: 4px 0 0;
  }
  dl div {
    display: grid;
    grid-template-columns: 170px minmax(0, 1fr);
    gap: 2px 18px;
    padding: 9px 0;
    border-top: 1px solid var(--color-rule);
    font-size: 15.5px;
    line-height: 1.5;
  }
  dt {
    font-weight: 600;
  }
  dd {
    margin: 0;
    color: var(--color-ink-2);
  }
  @container (max-width: 640px) {
    .features {
      grid-template-columns: minmax(0, 1fr);
      padding: 0 16px 24px;
    }
    nav {
      display: none;
    }
    dl div {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
