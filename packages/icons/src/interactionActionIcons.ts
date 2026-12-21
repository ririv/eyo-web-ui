import ban from '../assets/interaction/ban.svg?url&no-inline';
import check from '../assets/interaction/check.svg?url&no-inline';
import checkCheck from '../assets/interaction/check-check.svg?url&no-inline';
import close from '../assets/interaction/close.svg?url&no-inline';
import externalLink from '../assets/interaction/external-link.svg?url&no-inline';
import globe from '../assets/interaction/globe.svg?url&no-inline';
import shieldCheck from '../assets/interaction/shield-check.svg?url&no-inline';
import stop from '../assets/interaction/stop.svg?url&no-inline';
import terminal from '../assets/interaction/terminal.svg?url&no-inline';

export const interactionActionIconUrls = {
  ban,
  check,
  'check-check': checkCheck,
  close,
  'external-link': externalLink,
  globe,
  'shield-check': shieldCheck,
  stop,
  terminal,
} as const;

export type InteractionActionIcon = keyof typeof interactionActionIconUrls;
