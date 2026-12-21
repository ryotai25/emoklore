import type { CharacteristicKey } from "../config/characteristics";
import type { SkillCategory } from "../config/skill-categories";

/** 参照能力値の候補が1つも無いときの倒し先。スキーマの初期値と同じ */
const DEFAULT_CHARACTERISTIC: CharacteristicKey = "physical";

/** カスタム技能の区分と参照能力値から決まる値 */
export type CustomSkillTraits = {
  isBase: boolean;
  isExtra: boolean;
  /** 判定に使う能力値。必ず候補のどれかになる */
  characteristic: CharacteristicKey;
};

/**
 * カスタム技能の保存値から、判定と表示に使う値を導く。
 *
 * 作者が参照能力値の候補を絞ると、選択中の能力値が候補の外に取り残される。そのときは
 * 先頭の候補に倒す。
 *
 * **アイテムとアクターのミラーの両方がここを通る。** 本体はアクターの `prepareBaseData` を
 * 所持アイテムの準備より先に呼ぶので、ミラーはアイテム側で導いた値を読めない。
 */
export function resolveCustomSkill({
  category,
  characteristic,
  characteristicOptions,
}: {
  category: SkillCategory;
  characteristic: CharacteristicKey;
  characteristicOptions: Iterable<CharacteristicKey>;
}): CustomSkillTraits {
  const options = [...characteristicOptions];

  return {
    isBase: category === "base",
    isExtra: category === "extra",
    characteristic: options.includes(characteristic)
      ? characteristic
      : (options[0] ?? DEFAULT_CHARACTERISTIC),
  };
}
