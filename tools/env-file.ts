// リポジトリルートの .env を読む。雛形は .env.example。
//
// compose.yaml の補間は docker compose が自分で .env を読むので、Node側の道具が
// 読まないと、同じ項目が起動と検証で別の値になる。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * `.env` の内容を `process.env` に足す（ファイルが無ければ何もしない）。
 *
 * 扱うのはパス・ポート・名前だけなので、`KEY=VALUE` と `#` コメントで足りる。
 *
 * **すでにある環境変数を上書きしない。** `FVTT_PORT=30015 npm run verify:live`
 * のような一時的な指定が、`.env` に負けると驚く。
 */
export const loadEnvFile = () => {
  let text: string;
  try {
    text = readFileSync(fileURLToPath(new URL("../.env", import.meta.url)), "utf-8");
  } catch {
    return;
  }
  for (const line of text.split("\n")) {
    const [, key, raw] = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/i) ?? [];
    if (key === undefined || raw === undefined) continue;
    if (process.env[key] !== undefined) continue;
    process.env[key] = raw.trim().replace(/^["'](.*)["']$/, "$1");
  }
};
