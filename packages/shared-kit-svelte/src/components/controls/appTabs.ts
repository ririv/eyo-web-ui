export interface AppTabOption<TValue extends string = string> {
  value: TValue;
  label: string;
  /** 在该标签前画一条竖分隔线，用于区分标签分组。 */
  separatorBefore?: boolean;
}
