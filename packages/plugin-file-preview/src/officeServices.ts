import { AppPluginServiceKey } from '@ririv/app-plugin-runtime';
import type { OfficeFormat } from './components/office/officePackage';

/** Office routes by service key; the application catalog chooses the provider. */
export const officeFormatServices = {
  docx: AppPluginServiceKey.Word,
  xlsx: AppPluginServiceKey.Excel,
  pptx: AppPluginServiceKey.PowerPoint,
} as const satisfies Record<OfficeFormat, AppPluginServiceKey>;
