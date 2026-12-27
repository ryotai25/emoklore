// チャットカードの見本を作る。
//
// カードは「作らないと画面に無い」ので、シートと違って撮る前に一度動かす必要がある。
// 経路は `checks/` が実際に通しているものと同じにしてある——別の作り方をすると、
// 撮れた絵が実プレイで出るものと違いうる。
//
// 各シーンは作ったメッセージのidを返す。撮るのは `lib/shots.ts` の `captureCard`。
// 見本のアクターは `window.__shot.actor()` から引く。

import type { Page } from "@playwright/test";
import { DICE } from "./harness.ts";
import { SHOT_NAMES } from "./shot-fixtures.ts";

/**
 * 判定カード。要求の有無と、成功／失敗で見え方が変わる。
 *
 * 成功数は失敗（0）とファンブル（負）でも出すので、出目を落とした1枚も撮っておく。
 */
const skillRolls = (page: Page) =>
  page.evaluate(
    async ([names, hit, miss]) => {
      const actor = window.__shot.actor(names.character, "character");
      const ref = { kind: "skill", key: "keenObservation" } as const;

      const plain = (await actor.rollSkill(ref))!;
      const required = (await actor.rollSkill(ref, { requiredSuccess: 7 }))!;

      // 失敗の1枚だけ出目を落とす。終わったら必ず戻す（以降のシーンが全部ずれる）
      CONFIG.Dice.randomUniform = () => miss;
      const failed = (await actor.rollSkill(ref))!;
      CONFIG.Dice.randomUniform = () => hit;

      return {
        "skill-roll": plain.id,
        "skill-roll-required": required.id,
        "skill-roll-failed": failed.id,
      };
    },
    [SHOT_NAMES, DICE.alwaysHit, DICE.alwaysMiss] as const,
  );

/** 武器カード。攻撃→ダメージと押して、育ちきった姿を撮る */
const weaponCard = (page: Page) =>
  page.evaluate(async (names) => {
    const weapon = window.__shot.actor(names.character, "character").items.getName(names.weapon)!;

    const { id } = await window.__posted(weapon.use(), "weapon");
    await window.__rollAttack(id, "weapon");
    await window.__rollDamage(id, "weapon");

    return { "weapon-card": id };
  }, SHOT_NAMES);

/**
 * 怪異の攻撃カード。3枚を撮る。
 *
 * 判定ありは「出しただけ」と「判定→ダメージまで押した」の2枚。押す前の姿は
 * カードが最初に出る形なので、ここが読めるかどうかが実際の卓での見え方になる。
 * 判定なしは判定を持たないぶん、押す回数が1つ少ない姿になる。
 */
const kaiAttacks = (page: Page) =>
  page.evaluate(async (names) => {
    const kai = window.__shot.actor(names.kai, "kai");

    const fresh = await window.__posted(kai.useKaiAttack(0), "kaiAttack");

    const grown = await window.__posted(kai.useKaiAttack(0), "kaiAttack");
    await window.__rollAttack(grown.id, "kaiAttack");
    await window.__rollDamage(grown.id, "kaiAttack");

    const judgeless = await window.__posted(kai.useKaiAttack(1), "kaiAttack");
    await window.__rollDamage(judgeless.id, "kaiAttack");

    return {
      "kai-attack-fresh": fresh.id,
      "kai-attack": grown.id,
      "kai-attack-judgeless": judgeless.id,
    };
  }, SHOT_NAMES);

/** DLからの判定要求カード。チャット欄のボタン → ダイアログ、が実際の経路 */
const skillRequest = (page: Page) =>
  page.evaluate(async () => {
    const dialog = await window.__opened("Dialog", () =>
      document.querySelector<HTMLElement>("#chat-controls .em-request-skill")!.click(),
    );

    // ベース技能の併記は既定でオン。〈観察眼〉を選ぶと〈＊知覚〉が足され、
    // 印つきの並びが1枚に収まる（#82 の判断に要る）
    dialog.element.querySelector<HTMLOptionElement>(
      'option[value="skill:keenObservation"]',
    )!.selected = true;
    dialog.element.querySelector<HTMLInputElement>('[name="requiredSuccess"]')!.value = "2";
    dialog.element.querySelector<HTMLInputElement>('[name="bonus"]')!.value = "1";

    return { "skill-request": (await window.__submit(dialog)).id };
  });

/**
 * 共鳴判定の要求 → 結果 → ハウリング抽選の3枚。
 *
 * 3枚が1本に繋がっているので、まとめて1つのシーンにする。結果カードは要求カードの
 * ボタンからしか出ず、抽選カードは結果がトリプル以上でないと出ない。
 *
 * 共鳴表は同梱のコンペンディウム（汎用共鳴表「因縁タイプ」）を借りる。
 */
const resonanceChain = (page: Page) =>
  page.evaluate(async (names) => {
    const table = await window.__pack("emoklore.resonance-tables")!.getDocument("emokTableInnen1a");
    const kai = window.__shot.actor(names.kai, "kai");
    await kai.update({ "system.resonanceTable": table.uuid });

    const actor = window.__shot.actor(names.character, "character");
    // 共鳴値2＝2ダイス。出目1固定なので成功数4でトリプル以上になり、抽選まで進む
    const resonance = actor.system.resources.resonance.value;
    await actor.update({ "system.resources.resonance.value": 2 });

    const restore = await window.__actAs(actor);

    try {
      await window.__openSheet(kai.sheet, "play");
      const { message: request, card } = await window.__requestResonance(
        () =>
          kai.sheet.element.querySelector<HTMLElement>("[data-action=requestResonance]")!.click(),
        { intensity: "9" },
      );
      await kai.sheet.close();

      const outcome = await window.__rollResonance(card);
      const drawButton = await window.__cardElement(outcome.id, "[data-action=drawHowling]");

      const before = game.messages.size;
      drawButton.click();
      await window.__waitFor(() => game.messages.size > before, { label: "反応カード" });

      return {
        "resonance-request": request.id,
        "resonance-outcome": outcome.id,
        "howling-draw": window.__messages().at(-1)!.id,
      };
    } finally {
      // 共鳴判定は共鳴値を上げる。撮る前の姿に戻さないと、シートの絵が実行ごとに変わる
      await restore();
      await actor.update({ "system.resources.resonance.value": resonance });
    }
  }, SHOT_NAMES);

/**
 * カードの見本を全部作る。戻り値は `{ 名前: メッセージid }`。
 *
 * 並び順に意味がある。共鳴の連鎖は `game.user.character` を触るので最後に回す。
 */
export const createCardScenes = async (page: Page) => {
  const ids: Record<string, string> = {};
  for (const scene of [skillRolls, weaponCard, kaiAttacks, skillRequest, resonanceChain]) {
    Object.assign(ids, await scene(page));
  }
  return ids;
};
