/**
 * 技能への参照。外から来た値の検証と、「経路:キー」の1本の文字列との行き来を持つ。
 */

import { type BaseSkillKey, baseSkills, isBaseSkillKey } from "../config/base-skills";
import { isSkillKey, type SkillKey, skills } from "../config/skills";
import { joinCompact } from "./format";
import { typedEntries } from "./object";
import { describeSkillLabel } from "./skill";

/** 表に居ることを確かめた技能への参照。種別とキーが必ず対応する */
export type TableSkillRef = { kind: "skill"; key: SkillKey } | { kind: "base"; key: BaseSkillKey };

/**
 * 保存データや選択の値に書かれた、確かめる前の参照。使う前に `resolveSkillRef` を通す。
 *
 * カスタム技能（`data/character-like.ts` の `SkillRef` が持つ `custom`）は入らない。
 * アクター固有なので、配り物やDLの要求からは指せない。
 */
export type StoredSkillRef = {
  kind: "skill" | "base";
  key: string;
};

/**
 * 外から来た種別とキーを、表に居ることを確かめて参照に変える。
 *
 * 保存データ・DOMの dataset・フックからの差し替えのどれも型を裏切りうるので、
 * `CONFIG` を引く前にここを通す。種別かキーが未知なら null。
 */
export const resolveSkillRef = ({
  kind,
  key,
}: {
  kind: string | undefined;
  key: string | undefined;
}): TableSkillRef | null => {
  if (key === undefined) return null;
  if (kind === "skill") return isSkillKey(key) ? { kind, key } : null;
  if (kind === "base") return isBaseSkillKey(key) ? { kind, key } : null;

  return null;
};

/** 選択肢の value は「経路:キー」。selectの値は1本の文字列にしかならないので繋ぐ */
const SKILL_REF_SEPARATOR = ":";

/** 技能をひとつ選ばせる select の選択肢1件 */
export type SkillRefOption = { value: string; label: string; selected: boolean };

/** optgroup 1つぶん。通常技能と基本技能の2グループに分ける */
export type SkillRefGroup = { label: string; skills: SkillRefOption[] };

/**
 * 技能をひとつ選ばせるときの選択肢。通常技能と基本技能の2グループに分ける。
 *
 * 印（★ / ＊）を付けてシートの表記と揃える。47感情のような一望の必要は無いので、
 * 専用のピッカーは作らず optgroup 付きの素の select で足りる。
 *
 * @param selected 初期選択にする「経路:キー」。複数選択の select では渡さない
 */
export const buildSkillRefGroups = (selected?: string): SkillRefGroup[] => {
  const toOption = (ref: TableSkillRef) => {
    const value = toSkillRefValue(ref);
    return { value, label: describeSkillLabel(ref).markedLabel, selected: value === selected };
  };

  return [
    {
      label: _loc("EMOKLORE.SkillRequest.NormalSkills"),
      skills: typedEntries(CONFIG.EMOKLORE.skills).map(([key]) => toOption({ kind: "skill", key })),
    },
    {
      label: _loc("EMOKLORE.SkillRequest.BaseSkills"),
      skills: typedEntries(CONFIG.EMOKLORE.baseSkills).map(([key]) =>
        toOption({ kind: "base", key }),
      ),
    },
  ];
};

/**
 * 「経路:キー」を分解するだけで、表に居るかは確かめない。
 *
 * `buildSkillRefGroups` が組んだ選択肢の値を、保存する形に写すときに使う。
 * 判定や表示に使うなら `resolveSkillRefValue` を通す。
 */
export const parseSkillRefValue = (value: string): StoredSkillRef => {
  const [kind, key = ""] = value.split(SKILL_REF_SEPARATOR);
  return { kind: kind === "base" ? "base" : "skill", key };
};

/** 「経路:キー」を、表に居ることを確かめて参照に変える。未知なら null */
export const resolveSkillRefValue = (value: string): TableSkillRef | null => {
  const [kind, key] = value.split(SKILL_REF_SEPARATOR);
  return resolveSkillRef({ kind, key });
};

/** 参照を「経路:キー」に戻す。選択の初期値を組むときに使う */
export const toSkillRefValue = ({ kind, key }: StoredSkillRef): string =>
  `${kind}${SKILL_REF_SEPARATOR}${key}`;

/**
 * スキーマの choices に渡す表。キーは「経路:キー」、値は翻訳済み文字列ではなくi18nキー。
 *
 * 通常技能と基本技能を1本に混ぜてある。`choices` は組にしか使えず optgroup を作れないが、
 * 48件の表示名に重複が無いので、
 * 印が無くても取り違えは起きない。印を付けた並びが要るところは `buildSkillRefGroups`。
 */
export const skillRefChoices: Record<string, string> = Object.fromEntries([
  ...Object.entries(skills).map(([key, { label }]) => [`skill${SKILL_REF_SEPARATOR}${key}`, label]),
  ...Object.entries(baseSkills).map(([key, { label }]) => [
    `base${SKILL_REF_SEPARATOR}${key}`,
    label,
  ]),
]);

/** 判定のショートカットに要る形。`rollType` はシートの `data-roll-type` の値と対応する */
export type SkillRollShortcut = {
  rollType: "skill" | "base-skill";
  key: string;
  label: string;
};

/**
 * 「経路:キー」の並びを、判定のショートカットに要る形へ写す。
 *
 * `formatSkillRefs` が1本の文字列にするのに対し、こちらは技能ごとにボタンを並べたい
 * ところで使う。表に無いものは落とす（理由は `formatSkillRefs` と同じ）。
 */
export const toSkillRollShortcuts = (values: Iterable<string>): SkillRollShortcut[] =>
  [...values].flatMap((value): SkillRollShortcut[] => {
    const ref = resolveSkillRefValue(value);
    if (!ref) return [];

    return [
      {
        rollType: ref.kind === "base" ? "base-skill" : "skill",
        key: ref.key,
        label: describeSkillLabel(ref).markedLabel,
      },
    ];
  });

/**
 * 「経路:キー」の並びを表示名にする。「＊自我／心理」。
 *
 * 保存データの値は外から来るので、表に無いものは落とす（configのキーを改名しても、
 * 古いデータは尻切れの表示になるだけで済む）。区切りは `formatCharacteristicOptions` と同じ。
 */
export const formatSkillRefs = (values: Iterable<string>): string =>
  joinCompact(
    [...values].flatMap((value) => {
      const ref = resolveSkillRefValue(value);
      return ref ? [describeSkillLabel(ref).markedLabel] : [];
    }),
  );

/**
 * 通常技能に対応するベース技能のキー。
 *
 * 技能グループのキーは基本技能のキーと同じ綴りで、〈観察眼〉なら `perception`＝〈＊知覚〉に
 * なる（`docs/data-model.md`「グループは基本技能と同じ綴りのキーを使うが別のテーブル」）。
 * ルールブックが「〈観察眼〉または〈＊知覚〉で判定」と併記する形をそのまま作れる。
 *
 * 対応が無い技能（グループを持たないもの）は null。
 */
export const baseSkillOf = (key: string): string | null => {
  if (!isSkillKey(key)) return null;

  const { group } = CONFIG.EMOKLORE.skills[key];
  return group && isBaseSkillKey(group) ? group : null;
};
