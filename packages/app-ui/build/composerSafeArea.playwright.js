// 用 Playwright CLI 的 run-code 传入本文件；先打开开发服务器的 /?mock#/chat。
async (page) => {
  await page.setViewportSize({ width: 430, height: 932 });
  const close = page.locator('.mock-controls-surface .mock-controls-header button');
  if (await close.isVisible()) await close.click();
  const chat = page.locator('[data-keyboard-chat]');
  await chat.getByRole('textbox').first().waitFor({ timeout: 5000 });
  await chat.evaluate((node) => {
    document.documentElement.style.setProperty('--app-host-safe-bottom', '34px');
    // 非纯色页面也不能露出底板；先排除正文像素，只检查输入区自身的绘制。
    node.style.background = 'linear-gradient(#19495e, #337fa3)';
    node.querySelector('#messages-scroll-region').style.visibility = 'hidden';
  });

  const png = await page.screenshot();
  const [outside, beneathComposer] = await page.evaluate(async (base64) => {
    const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + base64)).blob());
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
    context.drawImage(image, 0, 0);
    const pixel = (x) => [...context.getImageData(x, image.height - 12, 1, 1).data];
    return [pixel(8), pixel(Math.floor(image.width / 2))];
  }, png.toString('base64'));

  if (outside.some((value, index) => Math.abs(value - beneathComposer[index]) > 2)) {
    throw new Error(`无正文时，输入栏下方仍有独立色块：${JSON.stringify({ outside, beneathComposer })}`);
  }
}
