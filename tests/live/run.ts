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
import { closeBrowser, ensureChrome, openPage, type Page } from "./lib/cdp.ts";
import { ORIGIN, TAG, VERIFY_FLAG, WORLD } from "./lib/config.ts";
import { createFixtures } from "./lib/fixtures.ts";
import { build, joinAsUser, preflight, startFoundry } from "./lib/foundry.ts";
import {
  type CheckModule,
  createRunner,
  DICE,
  installPageHelpers,
  messageOf,
  pinDice,
} from "./lib/harness.ts";
import { markCreated, sweepMarked } from "./lib/marks.ts";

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

preflight();

if (process.env.SKIP_BUILD !== "1") {
  log("ビルド中…");
  build();
}

log(`Foundryを起動中… ${ORIGIN}（world=${WORLD}）`);
const foundryProc = await startFoundry();

const { check, results } = createRunner({ log });
let page: Page | undefined;

try {
  await ensureChrome();
  page = await openPage();

  const who = await joinAsUser(page);
  log(`${who} でログインした`);

  await installPageHelpers(page);
  await pinDice(page, DICE.alwaysHit);

  const swept = await sweepMarked(page, VERIFY_FLAG, TAG);
  if (swept.length > 0) log(`前回の残骸を削除: ${swept.join(", ")}`);

  await markCreated(page, VERIFY_FLAG);
  const fixtures = await createFixtures(page);
  log(`検証用データを作成: ${fixtures.join(", ")}`);

  for (const group of CHECKS) {
    log(`\n${group.title}`);
    await group.run({ page, check });
  }
} catch (error) {
  // 途中で落ちた場合、通ったぶんだけ報告したうえで失敗として終わる。
  // 「チェックが1件も走らなかった」を成功と見分けられなくしない
  results.push({ name: "検証の実行", ok: false, error: messageOf(error) });
  console.error(`\n検証が中断した: ${messageOf(error)}`);
} finally {
  if (page) {
    // ゲームに入る前に落ちた場合、検証データはまだ1件も作られていない。sweepMarked は
    // game を読むので必ず失敗するが、消すものが無いので「手で消すこと」は誤報になる。
    // 入れたかどうかで分ける
    const joined = await page
      .eval(() => typeof game !== "undefined" && game?.ready === true)
      .catch(() => false);
    if (!joined) {
      log("\nゲームに入れていないので検証データは作られていない（後始末なし）");
    } else {
      try {
        const removed = await sweepMarked(page, VERIFY_FLAG, TAG);
        log(`\n検証用データを削除: ${removed.join(", ") || "なし"}`);
      } catch (error) {
        console.error(`検証用データの後始末に失敗した（手で消すこと）: ${messageOf(error)}`);
      }
    }
    page.close();
  }
  await closeBrowser();
  foundryProc.kill();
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
