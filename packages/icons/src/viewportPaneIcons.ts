import globe from '../assets/interaction/globe.svg?url&no-inline';
import phone from '../assets/viewport/phone.svg?url&no-inline';
import monitor from '../assets/viewport/monitor.svg?url&no-inline';

export const viewportPaneIconUrls = {
  browser: globe,
  android: phone,
  vnc: monitor,
  wayland: monitor,
} as const;
