// 对打开 Mock 聊天页的 Playwright CLI 会话用 run-code --filename 运行。
async (page) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    window.codexBridge = {
      platform: 'ios',
      onDockedKeyboardTransition(listener) {
        window.emitKeyboardTransition = listener;
        return () => {};
      },
    };
  });
  await page.reload();
  const controls = page.getByRole('complementary', { name: 'Mock Debug Controls' });
  await controls.waitFor();
  const collapse = controls.getByRole('button', { name: /收起 Mock 面板|Collapse Mock Controls/i });
  if (await collapse.isVisible()) await collapse.click();
  await page.waitForFunction(() =>
    document.querySelector('[data-ios-docked-keyboard-host] [data-keyboard-follow]') &&
    window.emitKeyboardTransition
  );

  const samples = await page.evaluate(async () => {
    const viewport = document.querySelector('.messages-viewport');
    const root = document.documentElement;
    const composer = document.querySelector('[data-keyboard-shift=bottom][class*=bottom-0]');
    const height = document.querySelector('.app-ui-shell').getBoundingClientRect().height;
    const durations = 600;
    const historyHeight = 44;
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    // 把使用百分比和像素的实际遮罩尺寸解析成像素，不依赖浏览器如何序列化 calc()。
    const probe = document.createElement('div');
    probe.style.cssText = 'position: absolute; visibility: hidden; pointer-events: none; width: 0';
    viewport.append(probe);
    const sample = () => {
      const style = getComputedStyle(viewport);
      probe.style.height = style.maskSize.slice('100% '.length);
      const bounds = viewport.getBoundingClientRect();
      const edge = bounds.top + probe.getBoundingClientRect().height;
      const scroll = viewport.querySelector('[data-keyboard-scroll]');
      probe.style.height = 'var(--messages-bottom-edge-height)';
      return {
        edge,
        fadeStart: edge - probe.getBoundingClientRect().height,
        viewportBottom: bounds.bottom,
        scrollBottom: scroll.getBoundingClientRect().bottom,
        scrollRange: scroll.scrollHeight - scroll.clientHeight,
        composerBottom: composer.getBoundingClientRect().bottom,
        outerMask: style.maskImage,
        innerMask: getComputedStyle(viewport.querySelector('.messages-edge-mask')).maskImage,
      };
    };

    const deviceBottomSafeArea = 34;
    const curve = { kind: 'bezier', points: [0.25, 0.8, 0.25, 1] };
    root.style.setProperty('--app-safe-area-bottom', `${deviceBottomSafeArea}px`);
    const resting = sample();
    window.emitKeyboardTransition({
      type: 'docked', height: height - 300, keyboardTop: height - 300 + historyHeight, curve,
      unoccludedHeight: height, durationMs: durations, bottomSafeArea: deviceBottomSafeArea,
    });
    root.style.setProperty('--app-safe-area-bottom', '0px');
    await pause(250);
    const opening = sample();
    await pause(460);
    const opened = sample();
    // 滚动容器确实绘制到历史栏背后，而不只扩大遮罩。是否命中这里不依赖该处恰好有消息。
    const scrollRect = viewport.querySelector('[data-keyboard-scroll]').getBoundingClientRect();
    const historyBackdrop = document.elementFromPoint(scrollRect.left + 4, height - 300 + historyHeight / 2);
    if (Math.abs(opened.scrollBottom - (height - 300 + historyHeight)) > 1 ||
      !historyBackdrop?.closest('[data-keyboard-scroll]')) {
      throw new Error(`历史栏背后的正文被裁切：${JSON.stringify(opened)}`);
    }
    const shell = document.querySelector('.app-ui-shell');
    const overlap = '--app-ios-keyboard-history-overlap';
    shell.style.setProperty(overlap, '0px');
    const withoutHistoryBackdrop = sample();
    shell.style.setProperty(overlap, `${historyHeight}px`);
    if (opened.scrollRange !== withoutHistoryBackdrop.scrollRange ||
      opened.composerBottom !== withoutHistoryBackdrop.composerBottom) {
      throw new Error('扩展历史栏背景改变了滚动范围或输入栏位置');
    }
    const flow = viewport.querySelector('[data-keyboard-flow]');
    const editor = composer.querySelector('.lexical-editor');
    editor.focus({ preventScroll: true });
    await new Promise(requestAnimationFrame);
    const distance = () => composer.getBoundingClientRect().top - flow.getBoundingClientRect().top;
    const start = distance();
    window.emitKeyboardTransition({
      type: 'dismissed', height, keyboardTop: height, curve,
      unoccludedHeight: height, durationMs: durations, bottomSafeArea: deviceBottomSafeArea,
    });
    // 占位晚一帧时，贴底正文先反向移动一个安全区，终点却仍然正确。
    for (let i = 0; i < 5; i++) {
      await new Promise(requestAnimationFrame);
      if (Math.abs(distance() - start) > 1) {
        throw new Error(`收起时正文和输入区错位：${start} → ${distance()}`);
      }
    }
    await pause(250);
    const closing = sample();
    // 动画中编辑草稿、更新末条消息，检查原来的编辑器和正文仍在参与显示。
    const scroll = viewport.querySelector('[data-keyboard-follow]');
    const last = [...flow.querySelectorAll('p')].findLast((p) => p.textContent.includes('Android'));
    const update = document.createElement('span');
    update.textContent = ' · live';
    last.append(update);
    const draft = editor.textContent;
    document.execCommand('insertText', false, 'live');
    await new Promise(requestAnimationFrame);
    const isVisible = (element) => {
      const rect = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(rect.left + 2, rect.top + rect.height / 2));
    };
    if (!composer.getAnimations().length || !scroll.getAnimations().length ||
      editor.textContent.length !== draft.length + 4 || !editor.textContent.includes('live') ||
      !isVisible(editor) || !isVisible(update)) {
      throw new Error('过渡期间输入栏或正文未实时显示：' + JSON.stringify({
        text: editor.textContent, editor: isVisible(editor), update: isVisible(update),
        inputMotion: composer.getAnimations().length, bodyMotion: scroll.getAnimations().length,
        incoming: update.getBoundingClientRect(), draft: editor.getBoundingClientRect(),
      }));
    }
    update.remove();
    await pause(460);
    const awaitingWebKit = sample();
    root.style.setProperty('--app-safe-area-bottom', `${deviceBottomSafeArea}px`);
    await pause(60);
    const closed = sample();
    probe.remove();
    return { resting, opening, opened, closing, awaitingWebKit, closed };
  });

  for (const _ of 'live') await page.keyboard.press('Backspace');
  const { resting, opened, closed } = samples;
  if (
    Object.values(samples).some(({ edge, fadeStart, outerMask, innerMask }) =>
      Math.abs(edge - resting.edge) > 1 || Math.abs(fadeStart - resting.fadeStart) > 1 ||
      outerMask === 'none' || innerMask !== 'none'
    ) ||
    Math.abs(resting.edge - resting.viewportBottom) > 1 ||
    resting.viewportBottom - opened.viewportBottom < 200 ||
    resting.composerBottom - opened.composerBottom < 200 ||
    Math.abs(resting.composerBottom - closed.composerBottom) > 1
  ) {
    throw new Error(`底部遮罩没有保持原位，或输入框未正常避让：${JSON.stringify(samples)}`);
  }
}
