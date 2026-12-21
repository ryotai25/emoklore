// 本体のCLIは型定義を同梱しない。使っている関数だけを宣言する
// （シグネチャは node_modules/@foundryvtt/foundryvtt-cli/lib/package.mjs のJSDoc）
declare module "@foundryvtt/foundryvtt-cli" {
  export function compilePack(src: string, dest: string): Promise<void>;
}
