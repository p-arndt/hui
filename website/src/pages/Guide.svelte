<script lang="ts">
  import Copy from "../lib/Copy.svelte";
  import { REPO } from "../lib/release";
</script>

<div class="guide">
  <h2>First steps</h2>
  <ol>
    <li><b>Get your hosts in.</b> If you use hop, they are already there. If not, choose <b>Import ~/.ssh/config</b> or <b>New host</b>.</li>
    <li><b>Open one.</b> Arrow keys and <kbd>Enter</kbd>, or a double click. A shell opens in a tab.</li>
    <li><b>Open its files.</b> <kbd>Ctrl+Shift+E</kbd> shows the folder your shell is in. Click a file, change it, <kbd>Ctrl+S</kbd>.</li>
    <li><b>Go to the next one.</b> <kbd>Esc</kbd> <kbd>Esc</kbd> brings you back to the hosts, <kbd>Ctrl+Shift+P</kbd> finds everything by name.</li>
  </ol>

  <h2>Pick a host from any app</h2>
  <p>Set a shortcut under Settings, General, Overlay shortcut. It has no default, so hui takes no key from other apps unasked. To use it with the window closed, turn on <b>Keep running in the background</b>.</p>

  <h2>From the command line</h2>
  <div class="lines">
    <Copy text="hui prod-web-1" label="Copy: open a host" />
    <Copy text="hui --files prod-web-1" label="Copy: open a host's files" />
  </div>
  <p>On macOS: <code>open -na hui --args prod-web-1</code></p>

  <h2>Change the keys</h2>
  <p>Settings, Keyboard: press the new keys and that's it. They are kept in <code>keybindings.json</code>, which you can also edit by hand. It applies when you save.</p>
  <pre>{`{
  "leader": "ctrl+b",
  "tab.new-shell": "ctrl+shift+y",
  "tab.close": ["ctrl+shift+w", "f4"]
}`}</pre>

  <h2>Where things are</h2>
  <dl>
    <div><dt>Hosts and tunnels</dt><dd><code>~/.ssh/hop.config</code></dd></div>
    <div><dt>Host keys</dt><dd><code>~/.ssh/known_hosts</code></dd></div>
    <div><dt>Config on Windows</dt><dd><code>%APPDATA%\hui</code></dd></div>
    <div><dt>Config on macOS</dt><dd><code>~/Library/Application Support/hui</code></dd></div>
    <div><dt>Config on Linux</dt><dd><code>~/.config/hui</code></dd></div>
  </dl>
  <p><a href="{REPO}#readme">More in the README</a></p>
</div>

<style>
  .guide {
    padding: 6px clamp(18px, 5cqw, 34px) 34px;
  }
  h2 {
    margin: 28px 0 8px;
    font-size: 19px;
    font-weight: 650;
  }
  h2:first-child {
    margin-top: 8px;
  }
  ol {
    margin: 0;
    padding-left: 22px;
  }
  li + li {
    margin-top: 9px;
  }
  b {
    font-weight: 600;
  }
  .lines {
    display: grid;
    gap: 8px;
    margin-bottom: 10px;
  }
  pre {
    margin: 12px 0 0;
    padding: 14px 16px;
    overflow-x: auto;
    border-radius: 11px;
    background: var(--color-paper);
    font: 14px/1.6 var(--font-outlier);
  }
  dl {
    margin: 0 0 16px;
  }
  dl div {
    display: grid;
    grid-template-columns: minmax(130px, 0.5fr) minmax(0, 1fr);
    gap: 14px;
    padding: 8px 0;
    border-top: 1px solid var(--color-rule);
  }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
