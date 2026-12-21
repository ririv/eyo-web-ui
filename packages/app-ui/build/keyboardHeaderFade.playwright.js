// 在 /?mock#/chat 用 Playwright CLI 的 run-code 运行。
async (page) => {
  await page.setViewportSize({ width: 430, height: 932 });
  const close = page.locator('.mock-controls-surface .mock-controls-header button');
  if (await close.isVisible()) await close.click();
  const scroll = page.locator('#messages-scroll-region');
  await scroll.waitFor();
  await scroll.evaluate((node) => {
    document.documentElement.setAttribute('data-ios-docked-keyboard-host', '');
    document.documentElement.style.setProperty('--app-header-height', '64px');
    node.style.visibility = 'visible';
    node.style.paddingTop = '0';
    node.querySelector('.chat-message-flow').style.display = 'none';
    const sample = document.createElement('div');
    sample.style.cssText = 'height:240px;flex:none;background:#f00000;';
    node.prepend(sample);
  });

  async function samplePixels() {
    const png = await page.screenshot();
    return page.evaluate(async (base64) => {
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + base64)).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
      context.drawImage(image, 0, 0);
      return [4, 90].map(y => [...context.getImageData(180, y, 1, 1).data]);
    }, png.toString('base64'));
  }

  const resting = await samplePixels();
  // 冻结键盘过渡中的呈现帧：实际实现动画移动滚动容器，而不是改 scrollTop。
  await scroll.evaluate((node) => { node.style.transform = 'translateY(-72px)'; });
  const moving = await samplePixels();
  const same = (a, b) => a.every((value, index) => Math.abs(value - b[index]) <= 2);
  if (same(resting[0], resting[1]) || !same(resting[1], [240, 0, 0, 255])) {
    throw new Error(`未建立标题渐隐的像素样本：${JSON.stringify(resting)}`);
  }
  if (!resting.every((pixel, index) => same(pixel, moving[index]))) {
    throw new Error(`键盘过渡使标题渐隐移动：${JSON.stringify({ resting, moving })}`);
  }
}
