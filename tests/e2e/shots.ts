// `npm run shots:e2e` の入口。フラグを環境変数に直して、採取（shots/）を走らせる。
//
//   npm run shots:e2e -- --out before
//
// フラグ:
//   --out <名前>    出力先を shots/<名前>/ にする（既定 current）。前後比較に使う
//   --probe         シートの min-width を打ち消して、下限より狭い姿も撮る
//   --matrix full   幅の変種もライト／ダークの両方で撮る（既定はライトのみ）
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    out: { type: "string", default: "current" },
    probe: { type: "boolean", default: false },
    matrix: { type: "string", default: "" },
  },
});

const { status } = spawnSync(
  "npx",
  ["--no-install", "foundryvtt-e2e", "test", "--config", "shots.config.ts"],
  {
    cwd: import.meta.dirname,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      SHOTS_OUT: values.out,
      SHOTS_PROBE: values.probe ? "1" : "",
      SHOTS_MATRIX: values.matrix,
    },
  },
);
process.exitCode = status ?? 1;
