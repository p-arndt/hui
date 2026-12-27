<script lang="ts">
  const REST: [string, string][] = [
    ["Your SSH config", "Import hosts from ~/.ssh/config. ProxyJump and ProxyCommand work as they do there."],
    ["Save with sudo", "Files only root may write open and save like any other."],
    ["Your own editor", "One click runs vim, nano or hx on the server, in a tab."],
    ["Pictures", "PNG, JPEG, WebP, SVG and more open right in the file tab."],
    ["Where you left off", "Tabs and splits come back on the next start, if you want them to."],
    ["Updates itself", "Signed releases, checked before they replace anything."],
  ];
  /** One period of the load curve, drawn twice so that it can run on for ever. */
  const LOAD = [22, 24, 20, 30, 44, 38, 26, 22, 34, 58, 47, 30, 24, 20, 26, 23];
  const curve = [...LOAD, ...LOAD, LOAD[0]].map((v, i) => `${i ? "L" : "M"}${i * 25} ${84 - v}`).join("");
</script>

<section class="band" id="features">
  <div class="wrap">
    <h2 class="rise">It keeps up with you.</h2>
    <div class="bento">
      <article class="panel rise wide">
        <div class="art lost" aria-hidden="true">
          <span class="node">Your laptop</span>
          <span class="wire"><i></i></span>
          <span class="node">prod-web-1</span>
          <span class="state"><b class="ok">Connected</b><b class="bad">Connection lost</b><b class="warn">Reconnecting</b></span>
        </div>
        <h3>Comes back by itself</h3>
        <p>Closed the lid, changed the Wi-Fi, rebooted the server: hui reconnects, with its shells and tunnels. If it would need a password for that, it stops and asks.</p>
      </article>

      <article class="panel rise">
        <div class="art pick" aria-hidden="true">
          <div class="field"><span>prod</span><i></i></div>
          <div class="row on">prod-web-1<small>Enter</small></div>
          <div class="row">prod-web-2</div>
          <div class="row">prod-db</div>
        </div>
        <h3>From any app</h3>
        <p>One system-wide shortcut, a few letters, Enter. You choose the keys.</p>
      </article>

      <article class="panel rise">
        <div class="art tunnels" aria-hidden="true">
          {#each [["5432", "prod-db", 0], ["3000", "grafana", 0.7], ["8080", "staging", 1.3]] as [port, to, delay] (port)}
            <div><code>:{port}</code><span class="wire"><i style:animation-delay="-{delay}s"></i></span><code>{to}</code></div>
          {/each}
        </div>
        <h3>Tunnels with names</h3>
        <p>Forwards are saved with the host and can start when it connects.</p>
      </article>

      <article class="panel rise">
        <div class="art load" aria-hidden="true">
          <svg viewBox="0 0 400 90" preserveAspectRatio="none">
            <g><path class="fill" d="{curve}V90H0Z" /><path class="line" d={curve} vector-effect="non-scaling-stroke" /></g>
          </svg>
          <div><span>CPU 6%</span><span>Memory 37%</span><span>4 ms</span></div>
        </div>
        <h3>The server's pulse</h3>
        <p>Load and latency in the status bar, read over the open connection.</p>
      </article>

      <article class="panel rise">
        <div class="art key" aria-hidden="true">
          <p>New server: build-box</p>
          <code>SHA256:kT9x4mQv7Lr2<br />WcN8eYp1HsZa6Bf0dUj</code>
          <div><span>Cancel</span><span class="yes">Trust it</span></div>
        </div>
        <h3>Honest about keys</h3>
        <p>An unknown host key stops and shows its fingerprint. A changed one is an error, always.</p>
      </article>
    </div>

    <dl>
      {#each REST as [name, text] (name)}
        <div class="rise"><dt>{name}</dt><dd>{text}</dd></div>
      {/each}
    </dl>
  </div>
</section>

<style>
  .bento {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    margin-top: 52px;
  }
  article {
    display: flex;
    flex-direction: column;
    padding: 12px 12px 26px;
  }
  .wide {
    grid-column: span 2;
  }
  article > h3 {
    margin: 22px 14px 6px;
  }
  article > p {
    margin-inline: 14px;
    max-width: 56ch;
    color: var(--color-ink-2);
    font-size: 16px;
  }
  .art {
    display: flex;
    flex-direction: column;
    justify-content: center;
    height: 210px;
    padding: 22px;
    overflow: hidden;
    border-radius: 13px;
    background: color-mix(in oklab, var(--color-paper) 62%, transparent);
    font-size: 14px;
  }
  .wire {
    position: relative;
    flex: 1;
    height: 2px;
    border-radius: 2px;
    background: var(--color-rule-2);
  }
  .wire i {
    position: absolute;
    inset: -2px 0;
    animation: travel 2.1s linear infinite;
  }
  .wire i::before {
    content: "";
    position: absolute;
    width: 26px;
    height: 6px;
    border-radius: 6px;
    background: linear-gradient(to right, transparent, var(--color-accent));
  }
  @keyframes travel {
    from {
      transform: translateX(0);
      opacity: 0;
    }
    12%,
    85% {
      opacity: 1;
    }
    to {
      transform: translateX(calc(100% - 26px));
      opacity: 0;
    }
  }

  /* Connected, lost, trying, connected: one nine-second loop for the wire and the words. */
  .lost {
    position: relative;
    flex-direction: row;
    align-items: center;
  }
  .node {
    padding: 13px 18px;
    border-radius: 12px;
    background: var(--color-paper-2);
    box-shadow: var(--shadow-raise);
    font-weight: 500;
    white-space: nowrap;
  }
  .lost .wire {
    background: var(--color-ok);
    animation: wire 9s linear infinite;
  }
  .lost .wire i {
    animation-duration: 1.5s;
  }
  .state {
    position: absolute;
    inset: auto 0 34px;
    display: grid;
    justify-items: center;
  }
  .state b {
    grid-area: 1 / 1;
    font-weight: 500;
    opacity: 0;
    animation: word 9s linear infinite;
  }
  .state .ok {
    color: var(--color-ok);
    opacity: 1;
    animation-name: word-ok;
  }
  .state .bad {
    color: var(--color-bad);
    animation-name: word-bad;
  }
  .state .warn {
    color: var(--color-warn);
    animation-name: word-warn;
  }
  @keyframes wire {
    0%,
    34% {
      background: var(--color-ok);
      clip-path: inset(-4px 0);
    }
    37%,
    50% {
      background: var(--color-bad);
      clip-path: inset(-4px 92% -4px 0);
    }
    54% {
      background: var(--color-warn);
      clip-path: inset(-4px 92% -4px 0);
    }
    72% {
      background: var(--color-warn);
      clip-path: inset(-4px 0);
    }
    75%,
    100% {
      background: var(--color-ok);
      clip-path: inset(-4px 0);
    }
  }
  @keyframes word-ok {
    0%,
    34%,
    76%,
    100% {
      opacity: 1;
    }
    37%,
    73% {
      opacity: 0;
    }
  }
  @keyframes word-bad {
    0%,
    34%,
    53%,
    100% {
      opacity: 0;
    }
    37%,
    50% {
      opacity: 1;
    }
  }
  @keyframes word-warn {
    0%,
    50%,
    75%,
    100% {
      opacity: 0;
    }
    54%,
    72% {
      opacity: 1;
    }
  }

  .pick {
    gap: 3px;
    padding: 20px 28px;
  }
  .field {
    display: flex;
    align-items: center;
    height: 38px;
    margin-bottom: 5px;
    padding: 0 13px;
    border-radius: 10px;
    background: var(--color-paper-2);
    box-shadow: var(--shadow-raise);
    font-size: 15px;
  }
  .field span {
    overflow: hidden;
    animation: typed 5s steps(4) infinite;
  }
  .field i {
    width: 2px;
    height: 17px;
    margin-left: 2px;
    background: var(--color-accent);
  }
  @keyframes typed {
    0%,
    8% {
      max-width: 0;
    }
    30%,
    100% {
      max-width: 4ch;
    }
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 34px;
    padding: 0 13px;
    border-radius: 9px;
    color: var(--color-ink-2);
  }
  .row.on {
    background: var(--color-accent-soft);
    color: var(--color-ink);
  }
  .row small {
    color: var(--color-accent-text);
    font-size: 13px;
  }

  .tunnels {
    gap: 20px;
  }
  .tunnels div {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .tunnels code:first-child {
    width: 48px;
  }
  .tunnels code:last-child {
    width: 66px;
    color: var(--color-ink-2);
  }

  .load {
    justify-content: flex-end;
    gap: 14px;
    padding: 0 0 18px;
  }
  .load svg {
    width: 100%;
    height: 130px;
  }
  .load g {
    animation: run 14s linear infinite;
  }
  .load .line {
    fill: none;
    stroke: var(--color-accent);
    stroke-width: 2;
    stroke-linejoin: round;
  }
  .load .fill {
    fill: var(--color-accent);
    opacity: 0.16;
  }
  @keyframes run {
    to {
      transform: translateX(-400px);
    }
  }
  .load div {
    display: flex;
    gap: 16px;
    padding-inline: 20px;
    color: var(--color-ink-2);
    font: 13px var(--font-outlier);
  }

  .key {
    gap: 14px;
    padding-inline: 28px;
  }
  .key p {
    font-weight: 600;
  }
  .key code {
    color: var(--color-warn);
    line-height: 1.6;
  }
  .key div {
    display: flex;
    gap: 8px;
  }
  .key span {
    padding: 6px 15px;
    border-radius: 8px;
    background: var(--color-hover);
  }
  .key .yes {
    background: var(--color-action);
    color: var(--color-action-ink);
  }

  dl {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 34px 40px;
    margin: 60px 14px 0;
  }
  dt {
    font-weight: 600;
  }
  dd {
    margin: 4px 0 0;
    color: var(--color-ink-2);
    font-size: 16px;
  }
  @media (max-width: 960px) {
    .bento,
    dl {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 640px) {
    .bento,
    dl {
      grid-template-columns: minmax(0, 1fr);
    }
    .wide {
      grid-column: auto;
    }
    .lost {
      padding-inline: 14px;
    }
    .node {
      padding: 11px 12px;
      font-size: 13px;
    }
  }
</style>
