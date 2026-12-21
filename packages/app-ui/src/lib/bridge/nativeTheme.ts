import { argb, mapNativePalette, readStaticSrgb, type NativePalette } from '../theme/nativePalette';
import { mapApprovalCodePalette, type ApprovalCodePalette } from '../theme/approvalCodePalette';

export type { NativePalette } from '../theme/nativePalette';

export function readNativePalette(element: HTMLElement): NativePalette {
  return mapNativePalette(nativeColorReader(element));
}

function nativeColorReader(element: HTMLElement): (token: string) => number {
  const style = getComputedStyle(element);
  let context: CanvasRenderingContext2D | undefined;
  return (token) => {
    const value = style.getPropertyValue(token).trim();
    const staticColor = readStaticSrgb(value);
    if (staticColor !== undefined) return staticColor;
    if (!CSS.supports('color', value)) throw new Error(`原生主题颜色无效：${token}`);
    if (!context) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const canvasContext = canvas.getContext('2d', { willReadFrequently: true });
      if (!canvasContext) throw new Error('无法创建主题颜色转换上下文');
      context = canvasContext;
    }
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return argb(r, g, b, a);
  };
}

/** 仅主题变化时转换颜色；不读取布局坐标，不参与键盘或手势逐帧同步。 */
export function observeNativePalette(changed: (palette: NativePalette, command: ApprovalCodePalette) => void) {
  let previous = '';
  const root = document.documentElement;
  const update = () => {
    const palette = readNativePalette(root);
    const command = mapApprovalCodePalette(nativeColorReader(root));
    const serialized = JSON.stringify({ palette, command });
    if (serialized === previous) return;
    previous = serialized;
    changed(palette, command);
  };
  update();
  const observer = new MutationObserver(update);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'style'],
  });
  return () => observer.disconnect();
}
