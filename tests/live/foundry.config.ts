import { defineConfig } from "foundry-live-test";
import { foundry, language, packages } from "./lib/environment.ts";

export default defineConfig({ foundry, language, packages, testDir: "checks" });
