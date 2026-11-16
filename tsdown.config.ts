import { defineConfig } from "tsdown"

export default defineConfig([
  {
    entry: "./lib/index.ts",
    platform: "node",
    tsconfig: "./tsconfig.build.json",
    dts: true,
  },
])
