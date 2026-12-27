<script lang="ts">
  import type { Demo } from "../demo/demo.svelte";

  let { demo, open }: { demo: Demo; open: (run: () => void) => void } = $props();

  const LEADER: [string, string][] = [
    ["o", "the host list"],
    ["n", "another shell on this host"],
    ["f", "files, at the shell's directory"],
    ["c", "Docker containers"],
    ["t", "this host's tunnels"],
    ["w", "close the tab"],
    ["h l", "previous, next tab"],
    ["1 … 9", "tab by number"],
    ["Tab", "the tab you were on before"],
    ["/", "find in the terminal"],
    ["b", "sidebar"],
    ["p", "palette"],
    ["?", "every key"],
  ];
  const DIRECT: [string, string][] = [
    ["Ctrl+Shift+P", "command palette"],
    ["Ctrl+Shift+T", "new shell on this host"],
    ["Ctrl+Shift+E", "files"],
    ["Ctrl+Shift+W", "close the tab"],
    ["Ctrl+Shift+F", "find in the terminal"],
    ["Ctrl+C", "copy the selection, else ^C"],
    ["Ctrl+V", "paste"],
    ["Esc Esc", "back to the hosts"],
  ];
</script>

{#snippet rows(keys: [string, string][])}
  <dl>
    {#each keys as [key, does] (key)}<div><dt><kbd>{key}</kbd></dt><dd>{does}</dd></div>{/each}
  </dl>
{/snippet}

<div class="keys">
  <h1>Keys</h1>
  <p>
    The shell gets every key except these, so vim and tmux on the server keep working. They are hop's keys, and you can rebind them.
    Most work in the hui on this screen too: <button type="button" onclick={() => open(() => (demo.leader = true))}>press Ctrl+O</button>.
  </p>
  <div class="columns">
    <section><h2>After <kbd>Ctrl+O</kbd></h2>{@render rows(LEADER)}</section>
    <section><h2>At any time</h2>{@render rows(DIRECT)}</section>
  </div>
</div>

<style>
  .keys {
    max-width: 960px;
    padding: 14px clamp(18px, 4cqw, 38px) 36px;
  }
  h1 {
    font-size: 30px;
    font-weight: 650;
    letter-spacing: -0.025em;
  }
  p {
    max-width: 66ch;
  }
  p button {
    padding: 0;
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  .columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 32px 64px;
    margin-top: 28px;
  }
  h2 {
    margin-bottom: 8px;
    font-size: 17px;
    font-weight: 600;
  }
  dl {
    margin: 0;
  }
  dl div {
    display: grid;
    grid-template-columns: 128px minmax(0, 1fr);
    align-items: baseline;
    padding: 7px 0;
    border-top: 1px solid var(--color-rule);
  }
  dd {
    margin: 0;
  }
  @container (max-width: 700px) {
    .columns {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
