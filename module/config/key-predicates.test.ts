import { describe, expect, it } from "vitest";
import { isAttackSkillKey } from "./attack-skills";
import { isBaseSkillKey } from "./base-skills";
import { isCharacteristicKey } from "./characteristics";
import { isHowlingCategory } from "./howling-categories";
import { isInitiativePresetKey } from "./initiative";
import { isResonantEmotionKey } from "./resonant-emotions";
import { isSkillCategory } from "./skill-categories";
import { isSkillGroupKey } from "./skill-groups";
import { isSkillKey } from "./skills";

// 表の隣に置いた型述語はどれも同じ形なので、まとめて見る
describe.each<[name: string, predicate: (value: string) => boolean, known: string]>([
  ["isAttackSkillKey", isAttackSkillKey, "fight"],
  ["isBaseSkillKey", isBaseSkillKey, "survival"],
  ["isCharacteristicKey", isCharacteristicKey, "physical"],
  ["isHowlingCategory", isHowlingCategory, "reflex"],
  ["isInitiativePresetKey", isInitiativePresetKey, "cardiacArrest"],
  ["isResonantEmotionKey", isResonantEmotionKey, "anger"],
  ["isSkillCategory", isSkillCategory, "normal"],
  ["isSkillGroupKey", isSkillGroupKey, "investigation"],
  ["isSkillKey", isSkillKey, "endurance"],
])("%s", (_name, predicate, known) => {
  it("表に居るキーを通す", () => {
    expect(predicate(known)).toBe(true);
  });

  it.each(["", "nonexistent"])("表に無いキーを弾く（%j）", (value) => {
    expect(predicate(value)).toBe(false);
  });

  // `in` で確かめると、どのオブジェクトも持つこれらがキーとして通り、
  // 引いた定義が関数になって先で TypeError になる
  it.each(["constructor", "toString", "__proto__"])("プロトタイプのキーを弾く（%s）", (value) => {
    expect(predicate(value)).toBe(false);
  });
});
