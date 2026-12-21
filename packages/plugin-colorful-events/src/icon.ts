import type { UiIcon } from '@ririv/app-plugin-runtime';

export const colorfulEventsIcon: UiIcon = Object.freeze({
  mount(host, props) {
    const icon = document.createElement('span');
    icon.style.display = 'inline-flex';
    icon.style.alignItems = 'center';
    icon.style.justifyContent = 'center';
    icon.style.width = `${props.size}px`;
    icon.style.height = `${props.size}px`;
    if (props.className) icon.className = props.className;
    const disc = document.createElement('span');
    disc.style.width = '75%';
    disc.style.height = '75%';
    disc.style.borderRadius = '9999px';
    disc.style.background = 'conic-gradient(#FF4D4F, #FF9F1C, #FFD43B, #34C759, #2F8CFF, #9B5DE5, #FF4D4F)';
    icon.append(disc);
    host.append(icon);
    return () => icon.remove();
  },
});
