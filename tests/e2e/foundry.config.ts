import { defineConfig } from "@ryotai25/foundryvtt-e2e";
import { foundry, language, packages } from "./lib/environment.ts";

export default defineConfig({ foundry, language, packages, testDir: "checks" });
