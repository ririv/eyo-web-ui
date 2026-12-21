export type LocalDeviceKind = 'computer' | 'phone' | 'tablet';

/** Android 以最短边 600dp（sw600dp）作为平板布局分界；所有 iPad 的最短边都在此之上，iPhone 都在此之下。 */
const TABLET_MIN_SHORT_SIDE = 600;

/**
 * 本机的设备形态。系统取自 app-server 的 platformOs；平板只能由界面所在屏幕判断，
 * 因此要求主指针为触摸，避免桌面浏览器连接移动端 app-server 时被误判成平板。
 */
export function localDeviceKind(
  os: string,
  screen: { width: number; height: number; coarsePointer: boolean },
): LocalDeviceKind {
  if (os !== 'android' && os !== 'ios') return 'computer';
  const shortSide = Math.min(screen.width, screen.height);
  return screen.coarsePointer && shortSide >= TABLET_MIN_SHORT_SIDE ? 'tablet' : 'phone';
}
