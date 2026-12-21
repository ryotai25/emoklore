import { formatRollFlavor, resonanceSkillName } from "../../chat/roll-flavor";
import { systemPath } from "../../constants";
import type { OwnedEmotions } from "../../rules/emotion-match";
import {
  isResonanceMatch,
  normalizeIntensity,
  type ResonanceMatch,
} from "../../rules/resonance-roll";
import { matchEmotion } from "../../utils/emotion";
import { buildEmotionTags } from "../helpers";
import {
  loadEmotionFieldPartials,
  pickEmotionsInto,
  readEmotions,
  removeEmotionFrom,
} from "./emotion-field";
import { fieldOf, numberOf, promptForm } from "./form";

export type ResonanceRollInput = {
  intensity: number;
  emotionMatch: ResonanceMatch;
};

const TEMPLATE = systemPath("templates/apps/resonance-roll.hbs");

/**
 * 共鳴判定の強度と共鳴感情を尋ねる。
 *
 * キャンセルされた場合は null を返す。`intensity` を渡すと強度の初期値になる
 * （怪異シートが共鳴プリセットの強度を差し込む導線）。
 *
 * **一致度は選んだ感情から自動で決まる。** DLは「∞共鳴感情：[憧憬（理想）]」の形で
 * 感情そのものを指定するので、PLが一致度を読み替える手間を省く。読み替えを自分で
 * したいとき（DLがマッチングを強制する場合など）のために、手動の3択も残してある。
 *
 * @param owned 判定するアクターの共鳴感情。自動判定の突き合わせ先
 */
export async function promptResonanceRoll({
  intensity,
  owned,
  emotions = [],
}: {
  intensity?: number;
  owned: OwnedEmotions;
  emotions?: readonly string[];
}): Promise<ResonanceRollInput | null> {
  await loadEmotionFieldPartials();
  const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    intensity,
    emotions: emotions.join(","),
    emotionTags: buildEmotionTags(emotions),
  });

  return promptForm({
    // 見出しは判定を振る側と同じ形にする。展開が要るのでキーでなく組み立てた文字列を渡す
    title: formatRollFlavor(resonanceSkillName()),
    content,
    okLabel: "EMOKLORE.Resonance.RollButton",
    read: (form) => readInput(form, owned),
    actions: {
      pickEmotions: (_event: Event, button: HTMLElement) => pickEmotionsInto(button),
      removeEmotion: (_event: Event, target: HTMLElement) => removeEmotionFrom(target),
    },
  });
}

/**
 * フォームの入力を読む。
 *
 * **ここでは弾かない。** 本体の `_onSubmit` は `(await callback()) ?? button.action` と
 * 書かれており、callback が null を返すと結果が文字列 `"ok"` にすり替わる。
 * 強度は `normalizeIntensity` で正規化して必ずオブジェクトを返す。
 */
function readInput(form: HTMLFormElement, owned: OwnedEmotions): ResonanceRollInput {
  const choice = fieldOf(form, "choice", RadioNodeList).value;

  return {
    intensity: normalizeIntensity(numberOf(fieldOf(form, "intensity", HTMLInputElement))),
    emotionMatch: isResonanceMatch(choice) ? choice : matchEmotion(owned, readEmotions(form)),
  };
}
