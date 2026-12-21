import { applyHostImeAnimation, clearMockHostImeGeometry, startHostImeTransition } from '$lib/viewport/hostIme';

/** 只模拟宿主发送的曲线与结束帧，模拟键盘本身独立绘制。 */
export function startMockImeAnimation(label: string) {
  const viewportHeight = window.innerHeight;
  const keyboardHeight = Math.min(280, viewportHeight * 0.4);
  const keyboard = document.createElement('div');
  keyboard.className =
    'pointer-events-none fixed inset-x-0 bottom-0 z-50 flex items-center justify-center border-t border-border-subtle bg-bg-secondary text-sm text-text-muted';
  keyboard.textContent = label;
  document.body.append(keyboard);
  let lifetime: 'running' | 'finished' = 'running';
  let pendingFrame = 0;
  const startedAt = performance.now();
  const geometry = { viewportHeight, safeBottom: 0, gestureLeft: 0 };
  const samples = Array.from({ length: 65 }, (_, i) => (i / 64) ** 2 * (3 - 2 * i / 64));
  let phase: 'opening' | 'open' | 'closing' = 'opening';
  const begin = (bottom: number, targetBottom: number, offset: number) =>
    startHostImeTransition({ ...geometry, bottom, targetBottom, durationMs: 260, samples,
      startedAtMs: Date.now() - (performance.now() - startedAt - offset) });
  begin(0, keyboardHeight, 0);

  function stop() {
    if (lifetime === 'finished') return;
    lifetime = 'finished';
    cancelAnimationFrame(pendingFrame);
    window.removeEventListener('resize', stop);
    keyboard.remove();
    clearMockHostImeGeometry();
  }

  function animate(now: number) {
    if (lifetime === 'finished') return;
    const elapsed = now - startedAt;
    const fraction = elapsed < 260 ? elapsed / 260 : elapsed < 910 ? 1 : 1 - (elapsed - 910) / 260;
    const progress = Math.min(1, Math.max(0, fraction));
    const bottom = keyboardHeight * (progress * progress * (3 - 2 * progress));
    keyboard.style.height = `${bottom}px`;
    if (phase === 'opening' && elapsed >= 260) {
      phase = 'open';
      applyHostImeAnimation({ ...geometry, bottom: keyboardHeight, progress: 1, running: false });
    }
    if (phase === 'open' && elapsed >= 910) {
      phase = 'closing';
      begin(keyboardHeight, 0, 910);
    }
    if (elapsed >= 1170) {
      applyHostImeAnimation({ ...geometry, bottom: 0, progress: 0, running: false });
      stop();
    }
    else pendingFrame = requestAnimationFrame(animate);
  }

  window.addEventListener('resize', stop);
  pendingFrame = requestAnimationFrame(animate);
  return stop;
}
