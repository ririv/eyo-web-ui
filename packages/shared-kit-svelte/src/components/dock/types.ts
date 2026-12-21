export interface DockTab<TKind extends string = string> {
  id: string;
  kind: TKind;
  title: string;
  closable?: boolean;
}
