import { defineConfig, runnerImport } from "vite";

// Compile the move and value matrices through Vite's TypeScript pipeline only for production.
// In development, use live rules so edits never leave stale lookup data.
async function compileAI() {
  const { module } =
    await runnerImport<typeof import("./src/ai/tables")>("./src/ai/tables.ts");
  return { __AI_TABLES__: JSON.stringify(module.rows) };
}

export default defineConfig(async ({ command }) => ({
  define: command === "build" ? await compileAI() : {},
  build: {
    sourcemap: true,
  },
  server: {
    open: true,
  },
  base: "./",
}));
