/// <reference types="vite/client" />

declare module '*.usdz?url' {
  const src: string;
  export default src;
}
