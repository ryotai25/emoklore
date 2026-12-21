/**
 * 怪異シートがテンプレートに渡すデータの組み立て。
 *
 * シート（`applications/kai-sheet.ts`）が持つのはパートの配線と操作のハンドラで、
 * 「テンプレートが何を受け取るか」はここが決める（共鳴者の `context/character.ts` と同じ形）。
 */

import type { KaiDataModel } from "../../data/kai";
import type { EmokloreActor } from "../../documents/actor";
import { fieldsOf } from "../../utils/schema";
import { enrichDocumentHTML } from "../../utils/sheet";
import { formatSuccessFormula } from "../../utils/weapon";
import { buildEmotionColumns, buildEmotionTags } from "../helpers";
import type { KaiSheetContext } from "../types";

/** このシートは type: "kai" にしか登録しないので、アクターは怪異に絞れる */
type KaiActor = EmokloreActor & { system: KaiDataModel };

/** ステータスタブ。憑依変異と共鳴表へのリンクは、描く直前に enrich する */
export const buildKaiStatusContext = async (
  actor: KaiActor,
): Promise<Pick<KaiSheetContext, "selectedEmotions" | "mutationHTML" | "resonanceTableLink">> => {
  const { emotions, mutation, resonanceTable } = actor.system;
  const selected = new Set<string>(emotions);

  return {
    // 並びはピッカーの列と同じ属性順にする
    selectedEmotions: buildEmotionTags(
      buildEmotionColumns(CONFIG.EMOKLORE.resonantEmotions, CONFIG.EMOKLORE.emotionAttributes)
        .flatMap((column) => column.emotions.map(({ key }) => key))
        .filter((key) => selected.has(key)),
    ),
    mutationHTML: await enrichDocumentHTML(actor, mutation),
    resonanceTableLink: resonanceTable
      ? await enrichDocumentHTML(actor, `@UUID[${resonanceTable}]`)
      : "",
  };
};

/** 攻撃タブ */
export const buildKaiAttacksContext = (
  actor: KaiActor,
): Pick<KaiSheetContext, "attackFields" | "attackRows"> => ({
  attackFields: fieldsOf(actor.system.schema, "attacks.element"),
  attackRows: actor.system.attacks.map((attack) => ({
    name: attack.name || _loc("EMOKLORE.ChatMessage.kaiAttack.UnnamedAttack"),
    dice: attack.judgeless
      ? _loc("EMOKLORE.Sheet.kai.JudgelessCheck", { successes: attack.fixedSuccess })
      : _loc("EMOKLORE.Sheet.kai.DiceCount", { dice: attack.diceCount }),
    target: attack.judgeless ? null : attack.target,
    damage: formatSuccessFormula(attack.damage),
    mpCost: attack.mpCost,
  })),
});
