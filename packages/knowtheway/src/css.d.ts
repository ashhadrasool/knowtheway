// CSS files are bundled as text (tsup loader and the vitest plugin both inline them as a string).
declare module '*.css' {
  const text: string;
  export default text;
}
