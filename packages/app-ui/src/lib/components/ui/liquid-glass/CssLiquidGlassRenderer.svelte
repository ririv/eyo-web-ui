<div aria-hidden="true" class="css-liquid-glass-renderer absolute inset-0"></div>

<style>
  .css-liquid-glass-renderer {
    border-radius: inherit;
  }

  .css-liquid-glass-renderer::before,
  .css-liquid-glass-renderer::after {
    position: absolute;
    inset: 0;
    content: '';
  }

  .css-liquid-glass-renderer::before {
    background: radial-gradient(
      circle at var(--liquid-glass-pointer-x) var(--liquid-glass-pointer-y),
      var(--color-liquid-glass-highlight) 0,
      transparent 42%
    );
    mix-blend-mode: screen;
    opacity: calc(var(--liquid-glass-energy) * 0.8);
  }

  .css-liquid-glass-renderer::after {
    border: 1px solid var(--color-liquid-glass-edge-light);
    border-radius: inherit;
    opacity: calc(0.72 + var(--liquid-glass-energy) * 0.28);
  }
</style>
