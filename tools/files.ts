// ツールが共有するファイルまわりの小物。
import { readdirSync } from "node:fs";
import path from "node:path";

/**
 * `dir` の下から拡張子の合うファイルを集める。`node_modules` は見ない
 * （`tests/live` は自分の依存を持つ）。
 *
 * 区切りはどのOSでも `/`。拾ったパスはテンプレートの参照や allowlist と文字列で
 * 突き合わせるので、OSの区切りのまま返すと Windows でだけ全部外れる。
 */
export const listFiles = (dir: string, exts: string[]): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && exts.some((ext) => entry.name.endsWith(ext)))
    .map((entry) => path.join(entry.parentPath, entry.name).split(path.sep).join("/"))
    .filter((file) => !file.includes("/node_modules/"));

/** ファイルが無いことによる失敗か */
export const isMissing = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "ENOENT";
