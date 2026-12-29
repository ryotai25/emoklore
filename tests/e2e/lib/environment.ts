// 実機検証と採取が共有する設定。各自の都合は環境変数か .env で変える（.env.example）。
import type { FoundryConfig } from "@ryotai25/foundryvtt-e2e";
import { loadEnvFile } from "../../../tools/env-file.ts";

loadEnvFile();

/** 本体を日本語化するモジュールの場所。本体は英語の訳しか持たない */
const translation = process.env.E2E_CORE_TRANSLATION;

export const foundry = ["14"];
export const language = process.env.E2E_LANG || "en";
export const packages: FoundryConfig["packages"] = [
  { path: "../../dist" },
  ...(translation ? [{ path: translation }] : []),
];
