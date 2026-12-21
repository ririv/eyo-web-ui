/** 网络图片可能一直不响应，限制等待时间，避免插件初始化无限挂起。 */
export async function loadBackgroundImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.referrerPolicy = 'no-referrer';
  image.src = url;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      image.decode(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('背景图片加载超时')), 15_000);
      }),
    ]);
    return image;
  } catch (error) {
    image.removeAttribute('src');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
