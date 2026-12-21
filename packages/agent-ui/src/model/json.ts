/** 组件库内部使用的 JSON 值；与任何后端协议的同名类型结构一致但互不依赖。 */
export type JsonValue =
  | number
  | string
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue | undefined };
