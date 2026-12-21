// 在移动 Chromium 的全新 Mock 聊天页，用 Playwright CLI run-code --filename 运行。
async (page) => {
  const control = page.getByRole('complementary', { name: 'Mock Debug Controls' });
  const closeControls = control.getByRole('button', { name: /收起 Mock 面板|Collapse Mock Controls/i });
  const openControls = control.getByRole('button', { name: /打开 Mock 面板|Expand Mock Controls/i });
  const sidebar = page.getByRole('button', { name: /打开侧边栏|Open sidebar/i });
  const pill = page.getByRole('button', { name: /验证 Plan Dock 切换/ });
  const scrollSelector = '[data-keyboard-scroll]';
  const pause = (ms) => page.waitForTimeout(ms);
  const fail = (message) => { throw new Error(message); };

  await page.setViewportSize({ width: 572, height: 772 });
  await closeControls.click();
  await sidebar.click();
  await page.getByRole('button', { name: '等待确认操作', exact: true }).click();
  await page.getByText('部署前请确认目标环境。', { exact: true }).waitFor();

  async function addPlan() {
    await openControls.click();
    await control.getByRole('button', { name: 'Plan', exact: true }).click();
    await closeControls.click();
    await pill.waitFor();
    await pause(450);
  }

  async function tap() {
    const box = await pill.boundingBox();
    if (!box) fail('找不到计划胶囊');
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  }

  async function capture(action, duration = 420) {
    const handle = await page.evaluateHandle(({ duration, scrollSelector }) => {
      const scroll = document.querySelector(scrollSelector);
      const flow = scroll.querySelector('[data-keyboard-flow]');
      const start = performance.now();
      const frames = [];
      function record() {
        const time = performance.now() - start;
        frames.push({
          top: flow.getBoundingClientRect().top,
          padding: parseFloat(getComputedStyle(scroll).paddingTop),
          position: scroll.scrollTop,
          range: scroll.scrollHeight - scroll.clientHeight,
        });
        if (time < duration) requestAnimationFrame(record);
      }
      record();
      return frames;
    }, { duration, scrollSelector });
    try {
      await action();
      await pause(duration);
      return await handle.jsonValue();
    } finally {
      await handle.dispose();
    }
  }

  function verify(frames, name, direction) {
    if (new Set(frames.map(({ padding }) => Math.round(padding))).size < 3) {
      fail(`${name}：留白没有经过中间值`);
    }
    for (let i = 1; i < frames.length; i++) {
      const a = frames[i - 1], b = frames[i];
      if (Math.abs(b.position - b.range) > 1) fail(`${name}：布局变化时丢失贴底`);
      if (direction && (b.top - a.top) * direction < -1.2) fail(`${name}：正文反向跳动`);
    }
  }

  await addPlan();
  const opened = await capture(tap);
  const closed = await capture(tap);
  if (opened[0].range !== 0 || opened.at(-1).range <= 1 || closed.at(-1).range !== 0) {
    fail('原始短会话没有跨过有无滚动范围的边界');
  }
  verify(opened, '临界短会话展开', 1);
  verify(closed, '临界短会话收起', -1);

  const basePadding = closed.at(-1).padding;
  const reversed = await capture(async () => {
    await tap();
    await page.waitForFunction(({ scrollSelector, basePadding }) =>
      parseFloat(getComputedStyle(document.querySelector(scrollSelector)).paddingTop) > basePadding + 30,
    { scrollSelector, basePadding }, { polling: 'raf', timeout: 3000 });
    await tap();
  }, 650);
  verify(reversed, '未展开完即收起', 0);
  if (Math.abs(reversed.at(-1).padding - basePadding) > 1 || reversed.at(-1).range !== 0) {
    fail('快速反向后没有恢复到收起位置');
  }

  await page.setViewportSize({ width: 572, height: 940 });
  await pause(200);
  const tallOpened = await capture(tap);
  const tallClosed = await capture(tap);
  if ([...tallOpened, ...tallClosed].some(({ range }) => range !== 0)) fail('全程短会话意外产生滚动');
  verify(tallOpened, '全程短会话展开', 1);
  verify(tallClosed, '全程短会话收起', -1);

  await page.setViewportSize({ width: 572, height: 772 });
  await sidebar.click();
  await page.getByRole('button', { name: 'Fibonacci Calculation', exact: true }).click();
  await addPlan();
  const longOpened = await capture(tap);
  const longClosed = await capture(tap);
  if (longOpened[0].range <= 1) fail('长会话没有可滚动内容');
  verify(longOpened, '长会话展开', 1);
  verify(longClosed, '长会话收起', -1);
  if (Math.abs(longOpened.at(-1).top - longOpened[0].top) > 1.2) fail('长会话贴底时正文被面板带动');

  return {
    threshold: { closed: opened[0].range, opened: opened.at(-1).range },
    reversalRestored: reversed.at(-1).range === 0,
    tall: tallClosed.at(-1).range,
    long: longOpened.at(-1).range,
  };
}
