/** 应用宿主生成的展示文本，不参与命令执行或审批。 */
export function readDisplayCommand(value: object): string | undefined {
  if ('hostDisplayCommand' in value && typeof value.hostDisplayCommand === 'string') {
    return value.hostDisplayCommand;
  }
}
