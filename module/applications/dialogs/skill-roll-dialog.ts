import { systemPath } from "../../constants";
import {
  requiredSuccesses,
  SUCCESS_REQUIREMENTS,
  type SuccessRequirement,
} from "../../rules/success";
import type { ModifierSet } from "../../rules/types";
import { formatSuccessRequirement } from "../../utils/requirement";
import { fieldOf, promptForm } from "./form";

export type SkillRollInput = {
  /** その場かぎりの修正。`resolveSkillRoll` の5系統目に入る */
  situational: ModifierSet;
  /** 要求された成功数。指定なしは0 */
  requiredSuccess: number;
};

const TEMPLATE = systemPath("templates/apps/skill-roll.hbs");

/**
 * 判定のオプションを尋ねる。ダイスボーナス・成功数修正・必要成功数の3つ。
 *
 * キャンセルされた場合は null を返す。`preset` を渡すと初期値になる（DLからの判定要求が
 * 指定したボーナスと成功数を差し込む導線）。
 *
 * 判定値修正はここでは尋ねない。ルール上の出どころが状態異常や極限共鳴の効果なので、
 * ActiveEffect の着地点（`mod.target`）で受けるほうが素直なため。器は共通なので、
 * 尋ねる必要が出たら入力を1つ足すだけで通る。
 */
export async function promptSkillRoll({
  bonus = 0,
  success = 0,
  requirement = "",
}: {
  bonus?: number;
  success?: number;
  requirement?: SuccessRequirement | "";
} = {}): Promise<SkillRollInput | null> {
  const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    bonus,
    success,
    requirements: SUCCESS_REQUIREMENTS.map((value) => ({
      value,
      label: formatSuccessRequirement(value),
      selected: value === requirement,
    })),
  });

  return promptForm({
    title: "EMOKLORE.RollOptions.Title",
    content,
    okLabel: "EMOKLORE.Resonance.RollButton",
    read: readInput,
  });
}

/**
 * フォームの入力を読む。
 *
 * **ここでは弾かない。** 本体の `_onSubmit` は `(await callback()) ?? button.action` と
 * 書かれており、callback が null を返すと結果が文字列 `"ok"` にすり替わる。
 * 空欄の数値入力は NaN になるので0に倒し、必ずオブジェクトを返す。
 */
function readInput(form: HTMLFormElement): SkillRollInput {
  const read = (name: string) => {
    const value = fieldOf(form, name, HTMLInputElement).valueAsNumber;
    return Number.isNaN(value) ? 0 : value;
  };

  const requirement = fieldOf(form, "requirement", HTMLSelectElement).value;

  return {
    // 判定値修正はこのダイアログでは尋ねないので0のまま
    situational: { bonus: read("bonus"), success: read("success"), target: 0 },
    // 選択肢の value は SuccessRequirement か空文字。空なら要求なし（0）
    requiredSuccess: isRequirement(requirement) ? requiredSuccesses(requirement) : 0,
  };
}

/** selectの値はDOM由来なので、成功度として名乗る前に確かめる */
const isRequirement = (value: string): value is SuccessRequirement =>
  SUCCESS_REQUIREMENTS.some((requirement) => requirement === value);
