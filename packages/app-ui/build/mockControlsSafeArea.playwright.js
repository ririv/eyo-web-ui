// 用 Playwright CLI 的 run-code 传入本文件；先打开开发服务器的 /?mock#/chat。
async (page) => {
  await page.setViewportSize({ width: 393, height: 852 });
  const panel = page.locator('.mock-controls-surface');
  const frame = page.locator('.mock-controls-frame');
  const close = panel.locator('button[aria-label]').first();
  await close.waitFor();

  await page.evaluate(() => {
    document.documentElement.style.setProperty('--app-safe-area-top', '62px');
    document.documentElement.style.setProperty('--app-safe-area-bottom', '34px');
  });

  const assertInFrame = async (target) => {
    const [outer, inner] = await Promise.all([frame.boundingBox(), target.boundingBox()]);
    if (!outer || !inner || inner.y < outer.y || inner.x < outer.x ||
        inner.y + inner.height > outer.y + outer.height + 1 ||
        inner.x + inner.width > outer.x + outer.width + 1) {
      throw new Error(`控件超出安全区：${JSON.stringify({ outer, inner })}`);
    }
  };
  const first = await close.boundingBox();
  const titleBar = await panel.locator('.mock-controls-header').boundingBox();
  if (!first || first.y < 74 || titleBar?.height !== 22) {
    throw new Error('窄屏首帧未避开顶部安全区，或标题栏被加高');
  }
  await close.click();
  const launcher = panel.getByRole('button');
  await assertInFrame(launcher);
  await launcher.click();
  await close.waitFor();

  const header = panel.getByText('Mock Controls', { exact: true });
  const handle = await header.boundingBox();
  if (!handle) throw new Error('未找到标题栏');
  await page.mouse.move(handle.x + 3, handle.y + 3);
  await page.mouse.down();
  await page.mouse.move(392, 851, { steps: 8 });
  await page.mouse.up();
  await assertInFrame(close);
  await assertInFrame(panel);

  await page.setViewportSize({ width: 852, height: 393 });
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--app-safe-area-top', '0px');
    document.documentElement.style.setProperty('--app-safe-area-left', '62px');
    document.documentElement.style.setProperty('--app-safe-area-right', '62px');
  });
  await assertInFrame(close);
  await assertInFrame(panel);
  await close.click();
  await assertInFrame(launcher);
}
