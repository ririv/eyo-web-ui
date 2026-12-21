import type { AppPluginRangeConfigurationField } from './types';

/** 校验持久化或界面提交的数值，不静默截断超出声明范围的数据。 */
export function parseAppPluginRange(
  value: unknown,
  field: AppPluginRangeConfigurationField,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < field.min ||
    value > field.max ||
    Math.abs((value - field.min) / field.step - Math.round((value - field.min) / field.step)) > 1e-8
  ) {
    throw new Error(`插件数值配置无效：${field.key}`);
  }
  return value;
}
