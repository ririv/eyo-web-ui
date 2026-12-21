// 由 web-ui 的 MobilePlatformRpc 接口生成，请勿手改。
import type { MobilePlatformRpc } from './mobilePlatformRpc';

const methods = {
  openBrowser: 'i-platform/openBrowser',
  openAuthorizationUrl: 'i-platform/openAuthorizationUrl',
  pickDirectory: 'i-platform/pickDirectory',
  fsList: 'i-platform/fsList',
  previewOpen: 'i-platform/previewOpen',
  pickComposerAttachments: 'i-platform/pickComposerAttachments',
  dictionaryRequest: 'i-platform/dictionaryRequest',
  dictionaryChooseLibrary: 'i-platform/dictionaryChooseLibrary',
} as const satisfies { [Key in keyof MobilePlatformRpc]: `i-platform/${Key}` };

export default methods;
