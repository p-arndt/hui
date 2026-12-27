<script lang="ts">
  import { calm } from "../lib/scene.svelte";

  const AFTER = [
    { key: "n", does: "Another shell on this host" },
    { key: "f", does: "Its files, at the shell's directory" },
    { key: "c", does: "Its Docker containers" },
    { key: "t", does: "Its tunnels" },
    { key: "o", does: "The host list" },
    { key: "h", does: "The tab to the left" },
    { key: "l", does: "The tab to the right" },
    { key: "/", does: "Find in the terminal" },
    { key: "p", does: "Every host and action by name" },
    { key: "?", does: "All keys on one card" },
  ];
  let at = $state(1);
  /** The leader goes down first, then the key. */
  let phase = $state<"leader" | "key">("key");
  let over = $state(false);

  function play(el: HTMLElement) {
    if (calm()) return;
    let seen = false;
    const watch = new IntersectionObserver(([e]) => (seen = e.isIntersecting));
    watch.observe(el);
    const t = setInterval(() => {
      if (!seen || over) return;
      if (phase === "key") phase = "leader";
      else {
        at = (at + 1) % AFTER.length;
        phase = "key";
      }
    }, 1000);
    return () => {
      clearInterval(t);
      watch.disconnect();
    };
  }
  function show(i: number): void {
    at = i;
    phase = "key";
  }
</script>

<section class="band" id="keys">
  <div class="wrap split" {@attach play}>
    <div>
      <h2 class="rise">Two keys to anywhere.</h2>
      <p class="lead rise">Press <kbd>Ctrl+O</kbd>, then one letter. That is the whole grammar, and the shell gets every other key, so vim, tmux and readline keep working. All of it can be rebound.</p>
      <div class="press rise" aria-hidden="true">
        <span class={{ down: phase === "leader" }}>Ctrl</span><span class={{ down: phase === "leader" }}>O</span>
        <span class={["last", { down: phase === "key" }]}>{AFTER[at].key}</span>
      </div>
    </div>
    <ul class="panel rise" onpointerenter={() => (over = true)} onpointerleave={() => (over = false)}>
      {#each AFTER as a, i (a.key)}
        <li class={{ on: i === at && phase === "key" }} onpointerenter={() => show(i)}><kbd>{a.key}</kbd>{a.does}</li>
      {/each}
    </ul>
  </div>

  <div class="wrap hop panel rise">
    <div>
      <h3>Already using hop?</h3>
      <p>hui is hop with a window: the same SSH engine, the same keys and the same host file. A host you add in one shows up in the other. Use hop in the terminal and hui on the desktop.</p>
    </div>
    <a class="button quiet" href="https://github.com/p-arndt/hop">See hop</a>
  </div>
</section>

<style>
  .split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 0.9fr);
    align-items: center;
    gap: 40px 72px;
  }
  .press {
    display: flex;
    gap: 12px;
    margin-top: 52px;
  }
  .press span {
    display: grid;
    place-items: center;
    min-width: 84px;
    height: 84px;
    padding: 0 22px;
    border-radius: 18px;
    background: linear-gradient(var(--color-paper-2), var(--color-paper-3));
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.18),
      0 0 0 1px var(--color-rule-2),
      0 9px 0 var(--color-rule),
      0 9px 0 1px var(--color-rule-2),
      0 26px 30px -12px rgb(0 0 0 / 0.5);
    font-size: 26px;
    font-weight: 500;
    transition:
      transform 160ms var(--ease),
      box-shadow 160ms var(--ease),
      color 160ms;
  }
  .press .last {
    margin-left: 18px;
  }
  .press .down {
    color: var(--color-accent-text);
    transform: translateY(7px);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 0.1),
      0 0 0 1px var(--color-accent),
      0 2px 0 var(--color-rule),
      0 2px 0 1px var(--color-accent),
      0 0 44px -6px var(--color-accent);
  }
  ul {
    margin: 0;
    padding: 10px;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 8px 12px;
    border-radius: 11px;
    color: var(--color-ink-2);
    transition:
      background 260ms,
      color 260ms;
  }
  li kbd {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 8px;
    background: var(--color-hover);
    font-size: 15px;
    transition:
      background 260ms,
      color 260ms;
  }
  .on {
    background: var(--color-hover);
    color: var(--color-ink);
  }
  .on kbd {
    background: var(--color-accent);
    color: var(--color-accent-ink);
  }
  .hop {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 24px 48px;
    margin-top: clamp(56px, 8vw, 100px);
    padding: 30px 34px;
  }
  .hop p {
    max-width: 68ch;
    margin-top: 6px;
    color: var(--color-ink-2);
  }
  .hop a {
    flex: none;
  }
  @media (max-width: 860px) {
    .split {
      grid-template-columns: minmax(0, 1fr);
    }
    .press span {
      min-width: 66px;
      height: 66px;
      padding: 0 16px;
      font-size: 21px;
    }
    .hop {
      flex-direction: column;
      align-items: start;
    }
  }
</style>
