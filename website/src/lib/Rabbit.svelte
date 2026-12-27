<script lang="ts" module>
  let runs = $state(0);
  /** Sends the rabbit across the page: a download is on its way. */
  export const hop = () => void runs++;
</script>

<script lang="ts">
  import rabbit from "../rabbit.webp";
</script>

{#key runs}
  {#if runs}<div class="run" aria-hidden="true"><img src={rabbit} alt="" /></div>{/if}
{/key}

<style>
  .run {
    position: fixed;
    left: 0;
    bottom: 12px;
    z-index: 50;
    pointer-events: none;
    opacity: 0;
    animation: run 1.7s linear;
  }
  img {
    display: block;
    width: 130px;
    filter: drop-shadow(0 14px 14px rgb(0 0 0 / 0.4));
    animation: hop 340ms cubic-bezier(0.3, 0, 0.7, 1) infinite alternate;
  }
  @keyframes run {
    from {
      opacity: 1;
      transform: translateX(-140px);
    }
    to {
      opacity: 1;
      transform: translateX(calc(100vw + 20px));
    }
  }
  @keyframes hop {
    from {
      transform: translateY(0) rotate(9deg);
    }
    to {
      transform: translateY(-58px) rotate(-9deg);
    }
  }
</style>
