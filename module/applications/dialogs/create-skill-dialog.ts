import { type CharacteristicKey, isCharacteristicKey } from "../../config/characteristics";
import {
  isSkillCategory,
  SKILL_CATEGORIES,
  type SkillCategory,
} from "../../config/skill-categories";
import { isSkillGroupKey, type SkillGroupKey } from "../../config/skill-groups";
import { systemPath } from "../../constants";
import { typedEntries } from "../../utils/object";
import { localizeSkillCategory } from "../../utils/skill";
import { fieldOf, promptForm } from "./form";

const TEMPLATE = systemPath("templates/apps/create-skill.hbs");

/** 参照能力値の既定。1つも選ばれていない技能を作れないようにするための足場 */
const DEFAULT_CHARACTERISTIC = "physical" satisfies CharacteristicKey;

/** 作成ダイアログが返す、検証済みの入力 */
export type CreateSkillInput = {
  name: string;
  category: SkillCategory;
  characteristicOptions: CharacteristicKey[];
  group: SkillGroupKey | "";
};

/**
 * カスタム技能の作成ダイアログ。
 *
 * 名前と区分と参照能力値は作ったあとから技能シートでも直せるが、最初に決まっていないと
 * 行が描けない（能力値が無いと目標値が出ない）ので、ここで揃えてから作る。
 *
 * 状態を持たず入力を1回受け取るだけなので DialogV2.prompt に載せている
 * （使い分けは docs/ui-design.md）。
 */
export async function promptCreateSkill(): Promise<CreateSkillInput | null> {
  const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    categories: buildCategoryOptions(),
    characteristics: buildCharacteristicOptions(),
    groups: buildGroupOptions(),
  });

  return promptForm({
    title: "EMOKLORE.Skill.Create",
    content,
    okLabel: "EMOKLORE.Skill.Create",
    read: readInput,
  });
}

const buildCategoryOptions = () =>
  SKILL_CATEGORIES.map((value) => ({
    value,
    label: localizeSkillCategory(value),
    // 通常技能が一番多いので既定にする
    checked: value === "normal",
  }));

const buildCharacteristicOptions = () =>
  typedEntries(CONFIG.EMOKLORE.characteristics).map(([value, { label, fa }]) => ({
    value,
    label,
    icon: fa,
    // 1つも選ばれていない状態を作らせない。外して別のものを選ぶぶんには自由
    checked: value === DEFAULT_CHARACTERISTIC,
  }));

const buildGroupOptions = () =>
  typedEntries(CONFIG.EMOKLORE.skillGroups).map(([value, { label }]) => ({ value, label }));

/**
 * フォームの入力を読む。
 *
 * **ここでは弾かない。** 本体の `_onSubmit` は `(await callback()) ?? button.action` と
 * 書かれており（`client/applications/api/dialog.mjs`）、callback が null を返すと
 * 結果が文字列 `"ok"` にすり替わったうえでダイアログも閉じる。入力し直す機会も無いまま
 * 呼び出し側に嘘の値が渡ってしまう。
 *
 * HTMLの `required` も使えない。ApplicationV2 の action がボタンのクリックを横取りして
 * `_onSubmit` を直接呼ぶため、本体のフォーム検証がそもそも走らない。
 *
 * そこで不正な状態を作れなくしてある。技能名が空なら呼び出し側が既定の名前を付け、
 * 参照能力値は既定で1つチェック済みにしたうえで、それでも空なら先頭に倒す。
 * 共鳴判定のダイアログが強度を正規化しているのと同じ考え方。
 *
 * 区分とグループも選択式なので普通は通るが、境界なので型述語は通しておく。
 */
function readInput(form: HTMLFormElement): CreateSkillInput {
  const name = fieldOf(form, "name", HTMLInputElement).value.trim();

  const rawCategory = fieldOf(form, "category", RadioNodeList).value;
  const category: SkillCategory = isSkillCategory(rawCategory) ? rawCategory : "normal";

  const checked = [
    ...form.querySelectorAll<HTMLInputElement>('input[name="characteristics"]:checked'),
  ]
    .map((input) => input.value)
    .filter(isCharacteristicKey);

  const rawGroup = fieldOf(form, "group", HTMLSelectElement).value;
  const group: SkillGroupKey | "" = isSkillGroupKey(rawGroup) ? rawGroup : "";

  return {
    name,
    category,
    characteristicOptions: checked.length > 0 ? checked : [DEFAULT_CHARACTERISTIC],
    group,
  };
}
