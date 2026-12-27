<script lang="ts">
  import { REPO } from "../lib/release";
</script>

<div class="about">
  <p>hop is an SSH client that lives in the terminal. hui is for when you'd rather have a real editor, a file tree to click and tabs to drag. So: hop, with a ui.</p>
  <h2>hop and hui</h2>
  <table>
    <thead><tr><td></td><th>hop</th><th>hui</th></tr></thead>
    <tbody>
      <tr><th>Runs in</th><td>your terminal</td><td>its own window</td></tr>
      <tr><th>SSH engine</th><td>pure Go</td><td>the same code</td></tr>
      <tr><th>Hosts</th><td>~/.ssh/hop.config</td><td>the same file</td></tr>
      <tr><th>Files</th><td>SFTP browser</td><td>tree and editor</td></tr>
      <tr><th>Keys</th><td>Ctrl+O, then a letter</td><td>the same, and shortcuts</td></tr>
    </tbody>
  </table>
  <p>You don't have to choose: a server you add in one shows up in the other. <a href="https://github.com/p-arndt/hop">Have a look at hop</a>.</p>
  <h2>How finished is it?</h2>
  <p>New. It is built and used on Windows every day; macOS and Linux get less testing. If something is off, <a href="{REPO}/issues">open an issue</a>.</p>
  <p class="links"><a href={REPO}>Source on GitHub</a><a href="{REPO}/blob/main/CHANGELOG.md">Changelog</a><a href="{REPO}/blob/main/LICENSE">MIT license</a></p>
</div>

<style>
  .about {
    max-width: 640px;
    padding: 22px clamp(18px, 5cqw, 34px) 34px;
  }
  h2 {
    margin: 24px 0 6px;
    font-size: 18px;
    font-weight: 600;
  }
  table {
    width: 100%;
    margin: 8px 0 14px;
    border-collapse: collapse;
    font-size: 15px;
    text-align: left;
  }
  tr + tr,
  tbody tr {
    border-top: 1px solid var(--color-rule);
  }
  th,
  td {
    padding: 8px 12px 8px 0;
    overflow-wrap: anywhere;
    vertical-align: top;
  }
  tbody th {
    color: var(--color-ink-2);
    font-weight: 500;
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 22px;
    margin-top: 26px;
  }
</style>
