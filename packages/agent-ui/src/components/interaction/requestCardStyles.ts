/** 请求字段共用字级、行高和外观；窄屏与宿主编辑器字号下限保持一致。 */
const REQUEST_FIELD_BASE_CLASS =
  'w-full rounded-xl bg-surface-inset px-3 text-[13px] leading-normal text-text-primary outline-none transition-colors placeholder:text-input-placeholder hover:bg-surface-hover focus:bg-surface-active max-md:text-[length:max(16px,1em)]';

export const REQUEST_MULTILINE_FIELD_CLASS = `${REQUEST_FIELD_BASE_CLASS} py-2.5`;
/** 单行标准尺寸：默认字号下窄屏 42px、宽屏 39px，不锁定高度。 */
export const REQUEST_SINGLE_LINE_FIELD_CLASS = `${REQUEST_FIELD_BASE_CLASS} py-[9.75px] max-md:py-[9px]`;

/** 字段标题与说明。 */
export const REQUEST_LABEL_CLASS = 'text-[13px] font-medium text-text-primary';
export const REQUEST_HINT_CLASS = 'text-[12px] leading-relaxed text-text-secondary';
