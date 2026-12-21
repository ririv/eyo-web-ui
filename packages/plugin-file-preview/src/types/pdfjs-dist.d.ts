declare module 'pdfjs-dist/legacy/build/pdf.mjs' {
  // pdfjs-dist 没有直接暴露这个 legacy 路径的类型声明，这里先用 any 保持构建可用。
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pdfjsLib: any;
  export = pdfjsLib;
}
