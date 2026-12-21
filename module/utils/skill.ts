/**
 * 技能の名前と印の見せ方。エモクロア固有だがルール計算ではないものを置く。
 *
 * `utils/weapon.ts` と同じ立ち位置で、`config/` の定義を翻訳・整形するところまでを持つ。
 */

import type { BaseSkillKey } from "../config/base-skills";
import type { CharacteristicKey } from "../config/characteristics";
import { isSkillCategory, skillCategories } from "../config/skill-categories";
import type { SkillGroupKey } from "../config/skill-groups";
import type { SkillKey } from "../config/skills";
import { joinCompact } from "./format";

/**
 * 区分ごとの見せ方。基本技能は `＊`、エクストラ技能は `★` を頭に付ける。
 *
 * 印そのものをキーにせず、印を含んだフォーマットをキーにしている。記号だけを
 * 翻訳できても、付ける位置は呼ぶ側が決めることになるため。
 */
const MARKED_LABEL_FORMATS = {
  base: "EMOKLORE.Format.baseSkill",
  extra: "EMOKLORE.Format.extraSkill",
} as const;

/**
 * 印だけを出すときの記号。名前に付ける位置は `MARKED_LABEL_FORMATS` が決めるが、
 * 印を独立した列に置く一覧では位置を決める必要が無いので、記号だけを引く
 */
const MARKS = {
  base: "EMOKLORE.Format.baseSkillMark",
  extra: "EMOKLORE.Format.extraSkillMark",
} as const;

const resolveMark = (isBase: boolean, isExtra: boolean): string => {
  if (isBase) return _loc(MARKS.base);
  return isExtra ? _loc(MARKS.extra) : "";
};

/**
 * 名前が置かれる文脈。**印を付けるかどうかはここで変わる。**
 *
 * `standalone`（既定）は名前だけが出る場所 — チャットの見出し、カード、効果の適用先、
 * 選択肢。区分を名前でしか示せないので、ルールブックと同じ `＊` / `★` を両方付ける。
 *
 * `grouped` は、置き場所そのものが区分を伝えている一覧。編集モードの技能リストと
 * NPCの基本技能の選択リストがこれにあたり、それぞれ一般技能だけ・基本技能だけが並ぶ。
 * `＊` は全件に付く冗長な印になるので落とす。`★` は一般技能の中でエクストラを
 * 区別するため、こちらでも付ける。
 *
 * 閲覧モードの技能タブはどちらでもない。一般技能と基本技能を同じ枠に並べ、印を名前とは
 * 別の列に置くので、`SkillLabel` の `mark` と `nameLabel` を使う。
 */
export type LabelContext = "standalone" | "grouped";

/** シートの一覧が名前を組み立てるときの文脈。呼ぶ側で綴らずこれを使う */
export const SHEET_CONTEXT: LabelContext = "grouped";

/**
 * 印つきの表示名を組み立てる。
 *
 * 直に呼ばず `describeSkillLabel` を通すこと。印を付けるかどうかの判断まで含めて
 * 1箇所にまとめてある。
 */
const markLabel = (
  label: string,
  isBase: boolean,
  isExtra: boolean,
  context: LabelContext,
): string => {
  if (isBase) {
    return context === "grouped" ? label : _loc(MARKED_LABEL_FORMATS.base, { name: label });
  }
  if (isExtra) return _loc(MARKED_LABEL_FORMATS.extra, { name: label });
  return label;
};

/**
 * どの技能を見せたいか。組込・基本は表から引き、カスタムは持っている値で名乗る。
 *
 * 分野（特化）はアクター側の値なので、表から引ける組込技能でも渡してもらう。
 * 基本技能は分野を持たない（`data/character-like.ts` の `baseSkills`）。
 */
export type SkillDescriptor =
  | { kind: "skill"; key: SkillKey; specialization?: string | undefined }
  | { kind: "base"; key: BaseSkillKey }
  | {
      kind: "custom";
      label: string;
      isBase: boolean;
      isExtra: boolean;
      specialization?: string | undefined;
    };

/**
 * 技能の名前まわり。3つの形を持つのは、場所によって足せるものが違うため。
 *
 * 編集モードは分野が入力欄なので名前に含められず、閲覧モードは「専門知識：民俗学」まで
 * 出したい。**どれを使うかはテンプレートが選ぶが、組み立て方はここが決める。**
 */
export type SkillLabel = {
  /** 翻訳済みの表示名。印も分野も含まない */
  label: string;
  /** 印つきの表示名。分野は含まない。編集モードの行はこれを使う */
  markedLabel: string;
  /** 印と分野まで込みの表示名。閲覧で名乗るのはこれ */
  displayLabel: string;
  /**
   * 区分の印だけ（`＊` / `★`）。区分を持たなければ空文字。
   *
   * 印を名前とは別の列に置くところが使う。文脈（`LabelContext`）によらず必ず入るので、
   * 対になる名前は `nameLabel` を使うこと（`markedLabel` と並べると印が二重になる）
   */
  mark: string;
  /** 分野まで込みで、印を含まない表示名。`mark` と別の列に並べる */
  nameLabel: string;
};

/**
 * 技能の名前の見せ方を決める。**技能名の見た目を決めるのはここ1箇所。**
 *
 * シート・チャットの見出し・判定要求カード・効果の適用先・各種の選択肢が、すべて
 * これを通る。印の付け方を変えるならここだけを直せばよい。
 *
 * `CONFIG.EMOKLORE` の label は i18nInit の performPreLocalization で翻訳済みなので、
 * ここでは参照するだけでよい。
 */
export const describeSkillLabel = (
  ref: SkillDescriptor,
  context: LabelContext = "standalone",
): SkillLabel => {
  const { label, markedLabel, mark } = resolveLabelParts(ref, context);
  const specialization = ref.kind === "base" ? undefined : ref.specialization;
  const withSpecialization = (name: string): string =>
    specialization ? _loc("EMOKLORE.Format.specialization", { name, specialization }) : name;

  return {
    label,
    markedLabel,
    mark,
    nameLabel: withSpecialization(label),
    // 印は名前に付き、分野はその後ろに続く（「★技能：専門」）。分野まで含めてから
    // 印を付けると、分野のほうが区分に掛かって見える
    displayLabel: withSpecialization(markedLabel),
  };
};

const resolveLabelParts = (
  ref: SkillDescriptor,
  context: LabelContext,
): Pick<SkillLabel, "label" | "markedLabel" | "mark"> => {
  if (ref.kind === "custom") {
    return {
      label: ref.label,
      markedLabel: markLabel(ref.label, ref.isBase, ref.isExtra, context),
      mark: resolveMark(ref.isBase, ref.isExtra),
    };
  }
  if (ref.kind === "base") {
    const { label } = CONFIG.EMOKLORE.baseSkills[ref.key];
    return {
      label,
      markedLabel: markLabel(label, true, false, context),
      mark: resolveMark(true, false),
    };
  }

  const { label, isExtra } = CONFIG.EMOKLORE.skills[ref.key];
  return {
    label,
    markedLabel: markLabel(label, false, isExtra ?? false, context),
    mark: resolveMark(false, isExtra ?? false),
  };
};

/** 技能1行の見せ方。名前まわりに、判定に使う能力値の見せ方を足したもの */
export type SkillDisplay = SkillLabel & {
  characteristic: CharacteristicKey;
  /** 能力値の翻訳済み表示名 */
  characteristicLabel: string;
  /** 能力値のFont Awesomeアイコンクラス */
  characteristicIcon: string;
};

/**
 * 技能1行の見せ方を組み立てる。
 *
 * 能力値は表ではなくアクターの保存値が正（選べる技能があり、効果でも動く）なので、
 * 引く側から渡してもらう。
 */
export const describeSkill = (
  ref: SkillDescriptor,
  characteristic: CharacteristicKey,
  context: LabelContext = "standalone",
): SkillDisplay => {
  const { label: characteristicLabel, fa } = CONFIG.EMOKLORE.characteristics[characteristic];

  return {
    ...describeSkillLabel(ref, context),
    characteristic,
    characteristicLabel,
    characteristicIcon: fa,
  };
};

/**
 * カスタム技能の区分の表示名。表に無い区分は空文字。
 *
 * `skillCategories` が持つのは labelKey（i18nキー）だけ。スキーマの choices と
 * 共有しているので preLocalize の対象にしておらず、翻訳は引く側で行う。
 *
 * **保存データを絞らずに引くと落ちる。** `choices` は入力を絞るだけで保存済みの値は
 * 直さないので、キーを改名したあとのデータには表に無い区分が入りうる。絞らずに引くと
 * `undefined.labelKey` で TypeError になる（`localizeHowlingCategory` と同じ扱い）。
 */
export const localizeSkillCategory = (category: string): string =>
  isSkillCategory(category) ? _loc(skillCategories[category].labelKey) : "";

/** 能力値の表示名。CONFIG.EMOKLORE の label は i18nInit で翻訳済み */
const localizeCharacteristic = (key: CharacteristicKey): string =>
  CONFIG.EMOKLORE.characteristics[key].label;

/** 参照能力値の並び。複数あるものは「身体／器用」のように連ねる */
export const formatCharacteristicOptions = (options: Iterable<CharacteristicKey>): string =>
  joinCompact([...options].map(localizeCharacteristic));

/** 技能グループの表示名。所属しないカスタム技能は「なし」 */
export const formatSkillGroup = (group: SkillGroupKey | ""): string =>
  group ? CONFIG.EMOKLORE.skillGroups[group].label : _loc("EMOKLORE.Common.None");
