/** 与具体生成器无关的 JSON 值，用于界面确实需要展示或提交结构化数据的边界。 */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue | undefined };
