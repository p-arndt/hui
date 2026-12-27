declare const __HUES__: Record<string, [accent: number, neutrals: number]>;
declare const __RELEASE__: {
  version: string;
  files: Record<"windows" | "darwin" | "linux", { url: string; size: number }>;
} | null;
