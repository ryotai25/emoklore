// 検証の入口。DLで入った `page` と、1項目を走らせる `check` を配る。
import { expect } from "@playwright/test";
import { test as base } from "foundry-live-test";
import { createFixtures } from "./fixtures.ts";
import { DICE, installPageHelpers, messageOf, pinDice } from "./harness.ts";

/** 検証1項目。`body` は合格なら要約を返し、不合格なら理由を投げる */
export type Check = (name: string, body: () => Promise<string | undefined>) => Promise<void>;

/** 道具を仕込み、出目を必ず当たるほうに固定したページ。検証用データはまだ無い */
export const bareTest = base.extend({
  page: async ({ foundry }, use) => {
    const page = await foundry.join("Gamemaster");
    await installPageHelpers(page);
    await pinDice(page, DICE.alwaysHit);
    await use(page);
  },
});

export const test = bareTest.extend<{ check: Check }>({
  page: async ({ page }, use) => {
    await createFixtures(page);
    await use(page);

    // エラーは foundry-live-test が見る。警告の通知と、文面が console と一致して
    // エラーに数えられない通知は、ここで見ないと誰も拾わない
    const unexpected = await page.evaluate(() =>
      window.__notes
        .filter((n) => !n.expected && (n.type === "error" || n.type === "warning"))
        .map((n) => `${n.type}: ${n.message}`),
    );
    expect(unexpected, "想定外の通知が出ていない").toEqual([]);
  },

  // 1件落ちても続ける。どこまで壊れたかを1回の実行で見渡すため
  // biome-ignore lint: Playwright は依存する fixture が無くても分割代入を求める
  check: async ({}, use, testInfo) => {
    await use((name, body) =>
      base.step(name, async () => {
        const outcome = await body().then(
          (detail) => ({ ok: true, detail }),
          (error: unknown) => ({ ok: false, detail: messageOf(error) }),
        );
        expect.soft(outcome.ok, `${name}: ${outcome.detail}`).toBe(true);
        testInfo.annotations.push({ type: name, description: outcome.detail ?? "" });
      }),
    );
  },
});
