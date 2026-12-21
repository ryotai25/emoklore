/**
 * カスタム技能の区分。ルールブックが技能を3つに分けているのに対応する。
 *
 * 組込の技能は「どの表に居るか」（`skills` / `baseSkills`）と `isExtra` フラグで
 * 区分を表しているが、カスタム技能は表が1つしかないので値として持つ。
 *
 * `config/` の他の定義と違って **`CONFIG.EMOKLORE` には載せない。** 3つの意味は
 * コードに直接書かれていて（`base` がレベル1固定と目標値=能力値を、`extra` が
 * 技能ポイント2倍を決める）、汎用の仕組みに回っていない。`CONFIG` に出すと、
 * 4つ目のキーを足せばラジオとラベルは増えるのに挙動が何も付いてこない、
 * **存在しない拡張点を広告する**ことになる。他の表は全部が汎用に回されているので、
 * そこが違う。
 */

export interface SkillCategoryConfig {
  labelKey: string;
}

/** 区分の並び。作成ダイアログのラジオがこの順に出る */
export const SKILL_CATEGORIES = ["base", "normal", "extra"] as const;

export type SkillCategory = (typeof SKILL_CATEGORIES)[number];

export const skillCategories: Record<SkillCategory, SkillCategoryConfig> = {
  base: { labelKey: "EMOKLORE.Item.skill.Category.base" },
  normal: { labelKey: "EMOKLORE.Item.skill.Category.normal" },
  extra: { labelKey: "EMOKLORE.Item.skill.Category.extra" },
};

/** 区分キーかどうか。フォームの入力など、外から来た文字列を絞るときに通す */
export const isSkillCategory = (value: string): value is SkillCategory =>
  Object.hasOwn(skillCategories, value);

/**
 * スキーマの choices に渡す表。値は翻訳済み文字列ではなくi18nキー。
 *
 * 描画時に formInput の localize が解決する（`attackSkillChoices` と同じ理由で、
 * スキーマ定義の時点で翻訳に触らない）
 */
export const skillCategoryChoices: Record<string, string> = Object.fromEntries(
  Object.entries(skillCategories).map(([key, { labelKey }]) => [key, labelKey]),
);
