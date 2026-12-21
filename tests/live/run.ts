// FoundryVTTを実際に起動し、ヘッドレスChromeでシステムを動かして検証する。
//
// 型チェックとvitestでは捕まらないものを見る。スキーマがCONFIGと食い違っていないか、
// シートが描けるか、ロールが飛ぶか、チャットカードのボタンが順に進むか。
// どれも「起動して触ってみる」以外に確かめようがない。
//
//   npm run verify:live
//
// **CIでは回さない。** FoundryVTT本体（要ライセンス）とChromeがローカルに要るため。
// 設定は lib/config.ts、規約は docs/testing.md を参照。
//
// 検証を足すときは checks/ にファイルを1つ作って CHECK_FILES に並べる。
// 並べ忘れたファイルは黙って回らない事故になるので、着手前に突き合わせて落とす。

import { readdirSync } from "node:fs";
import { TAG, VERIFY_FLAG } from "./lib/config.ts";
import { createFixtures } from "./lib/fixtures.ts";
import { withFoundry } from "./lib/foundry.ts";
import { type CheckModule, createRunner, DICE, pinDice } from "./lib/harness.ts";

// 並び順に意味がある。土台（登録・スキーマ）から先に見て、
// 総合（エラーの有無）は全部触ったあとで見る
const CHECK_FILES = [
  "registration.ts",
  "schema.ts",
  "character-sheet.ts",
  "skill-roll.ts",
  "skill-request.ts",
  "custom-skill.ts",
  "weapon.ts",
  "npc-kai.ts",
  "emotion-picker.ts",
  "emotion-match.ts",
  "resonance-request.ts",
  "boundary.ts",
  "armor.ts",
  "howling.ts",
  "active-effect.ts",
  "skill-mod-display.ts",
  "combat.ts",
  "import.ts",
  "automation.ts",
  "console.ts",
];

const present = readdirSync(new URL("./checks/", import.meta.url))
  .map(String)
  .filter((file) => file.endsWith(".ts"));
const unregistered = present.filter((file) => !CHECK_FILES.includes(file));
const notFound = CHECK_FILES.filter((file) => !present.includes(file));
if (unregistered.length + notFound.length > 0) {
  if (unregistered.length > 0)
    console.error(
      `checks/ にあるのに CHECK_FILES に並んでいない（回らない）: ${unregistered.join(", ")}`,
    );
  if (notFound.length > 0)
    console.error(`CHECK_FILES にあるのに checks/ に無い: ${notFound.join(", ")}`);
  process.exit(1);
}

const CHECKS: CheckModule[] = await Promise.all(
  CHECK_FILES.map((file) => import(`./checks/${file}`)),
);

const log = (msg: string) => console.log(msg);

const { check, results } = createRunner({ log });

const aborted = await withFoundry({ mark: VERIFY_FLAG, prefix: TAG }, async (page) => {
  await pinDice(page, DICE.alwaysHit);
  const fixtures = await createFixtures(page);
  log(`検証用データを作成: ${fixtures.join(", ")}`);

  for (const group of CHECKS) {
    log(`\n${group.title}`);
    await group.run({ page, check });
  }
});

// 途中で落ちた場合、通ったぶんだけ報告したうえで失敗として終わる。
// 「チェックが1件も走らなかった」を成功と見分けられなくしない
if (aborted !== null) {
  results.push({ name: "検証の実行", ok: false, error: aborted });
  console.error(`\n検証が中断した: ${aborted}`);
}

const failed = results.filter((r) => !r.ok);
const passed = results.length - failed.length;

log(`\n${"─".repeat(60)}`);
if (results.length === 0) {
  console.error("チェックが1件も実行されなかった");
  process.exit(1);
}
if (failed.length > 0) {
  console.error(`実機検証 NG: ${passed}/${results.length} 通過`);
  for (const f of failed) console.error(`  - ${f.name}: ${f.error}`);
  process.exit(1);
}
log(`実機検証 OK: ${passed}件すべて通過`);
