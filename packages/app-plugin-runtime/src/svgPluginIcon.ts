import type { UiIcon } from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';

export interface SvgPluginIconShape {
  readonly d: string;
  readonly fill?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly opacity?: number;
}

/** 内置插件统一的 24×24 扁平彩色图标。 */
export function createSvgPluginIcon(shapes: readonly SvgPluginIconShape[]): UiIcon {
  return Object.freeze({
    mount(host, props) {
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('width', String(props.size));
      svg.setAttribute('height', String(props.size));
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      if (props.className) svg.setAttribute('class', props.className);
      for (const shape of shapes) {
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', shape.d);
        if (shape.fill) path.setAttribute('fill', shape.fill);
        if (shape.stroke) {
          path.setAttribute('stroke', shape.stroke);
          path.setAttribute('stroke-width', String(shape.strokeWidth ?? 1.8));
        }
        if (shape.opacity !== undefined) path.setAttribute('opacity', String(shape.opacity));
        svg.append(path);
      }
      host.append(svg);
      return () => svg.remove();
    },
  });
}
