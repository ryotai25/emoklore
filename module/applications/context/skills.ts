/**
 * 技能タブのコンテキストの組み立て。
 *
 * 共鳴者と人間NPCは `CharacterLikeDataModel` を共有しており、技能タブの行データも
 * 同じ形になる。どちらのシートもここを通ることで、行の見せ方（印・分野・段入力）が
 * 2系統に分かれない。
 */

import type { CharacterLikeDataModel } from "../../data/character-like";
import type { EmokloreActor } from "../../documents/actor";
import { calculateTotalSkillPoints, SKILL_POINT_MAX } from "../../rules/character-points";
import { SKILL_LEVEL_MAX } from "../../rules/limits";
import { resolveSkillRoll } from "../../rules/skill-roll";
import { type AttributedChange, resolveRowScopes } from "../../utils/effect-breakdown";
import type { ModifierTarget } from "../../utils/effect-keys";
import { typedEntries } from "../../utils/object";
import { describeSkill, SHEET_CONTEXT } from "../../utils/skill";
import { buildSkillLevelSegments } from "../helpers";
import type {
  BaseSkillRow,
  CustomSkillRow,
  ScopeMod,
  SkillEditGroup,
  SkillGroupSection,
  SkillPlayRow,
  SkillRow,
  SkillRowMod,
  SkillsContext,
} from "../types";
import {
  buildCharacteristicMod,
  buildRowMod,
  buildScopeMod,
  collectModifierChanges,
} from "./skill-mods";

/** 能力値と技能を持つアクター。character と npc のシートがこの形に絞って渡す */
export type CharacterLikeActor = EmokloreActor & { system: CharacterLikeDataModel };

/**
 * 1行ぶんの効果修正の表示データ。実効値は判定と同じ道（`getSkillRollContext` +
 * `resolveSkillRoll`）から出すので、セルの値とチャットの式が食い違わない。
 */
const buildRollMod = (
  actor: CharacterLikeActor,
  ref: Parameters<CharacterLikeDataModel["getSkillRollContext"]>[0],
  own: ModifierTarget,
  characteristic: string,
  group: string,
  changes: AttributedChange[],
): SkillRowMod => {
  const { params } = actor.system.getSkillRollContext(ref);
  const spec = resolveSkillRoll(params);
  return buildRowMod(params, spec, resolveRowScopes(own, characteristic, group), changes);
};

/**
 * 技能の表示用データ。
 *
 * 名前と区分は CONFIG.EMOKLORE 側の定義なので `describeSkill` が合流させる。ここが足すのは
 * アクター側の値と、編集モードの入力に要るものだけ。
 */
const buildSkills = (
  actor: CharacterLikeActor,
  changes: AttributedChange[],
): Record<string, SkillRow> =>
  Object.fromEntries(
    typedEntries(CONFIG.EMOKLORE.skills).map(([key, { isExtra, group }]) => {
      const entry = actor.system.skills[key];
      return [
        key,
        {
          // 分野は名前の一部として名乗る。組み立ては describeSkill が持つ
          ...describeSkill(
            { kind: "skill", key, specialization: entry.specialization },
            entry.characteristic,
            SHEET_CONTEXT,
          ),
          field: actor.system.schema.getField(["skills", key]),
          isExtra: isExtra ?? false,
          level: entry.level,
          target: entry.target,
          specialization: entry.specialization,
          name: `system.skills.${key}.level`,
          levelSegments: buildSkillLevelSegments(entry.level),
          rollMod: buildRollMod(
            actor,
            { kind: "skill", key },
            { kind: "collection", collection: "skills", key },
            entry.characteristic,
            group,
            changes,
          ),
        },
      ];
    }),
  );

/** 基本技能の表示用データ。目標値と能力値はアクター側が正 */
const buildBaseSkills = (actor: CharacterLikeActor, changes: AttributedChange[]): BaseSkillRow[] =>
  typedEntries(actor.system.baseSkills).map(([key, { characteristic, target }]) => ({
    ...describeSkill({ kind: "base", key }, characteristic, SHEET_CONTEXT),
    key,
    group: CONFIG.EMOKLORE.baseSkills[key].group,
    target,
    rollMod: buildRollMod(
      actor,
      { kind: "base", key },
      { kind: "collection", collection: "baseSkills", key },
      characteristic,
      CONFIG.EMOKLORE.baseSkills[key].group,
      changes,
    ),
  }));

/**
 * カスタム技能の表示用データ。
 *
 * 判定に効く値はアクター側のミラー（`system.customSkills`）から引く。ミラーは
 * `prepareBaseData` が作るので、効果を適用したあとのレベルと目標値がそのまま入っている。
 * 並び順も `actor.items` の順のままなので、アイテムを引き直さない。
 */
const buildCustomSkills = (
  actor: CharacterLikeActor,
  changes: AttributedChange[],
): CustomSkillRow[] =>
  Object.entries(actor.system.customSkills).map(([id, entry]) => {
    const options = entry.characteristicOptions.map((key) => ({
      value: key,
      label: CONFIG.EMOKLORE.characteristics[key].label,
      selected: key === entry.characteristic,
    }));

    return {
      ...describeSkill(
        { kind: "custom", label: entry.label, isBase: entry.isBase, isExtra: entry.isExtra },
        entry.characteristic,
        SHEET_CONTEXT,
      ),
      id,
      group: entry.group,
      level: entry.level,
      target: entry.target,
      isBase: entry.isBase,
      isExtra: entry.isExtra,
      characteristicOptions: options,
      hasCharacteristicChoice: options.length > 1,
      name: `system.customSkills.${id}.level`,
      levelSegments: buildSkillLevelSegments(entry.level),
      rollMod: buildRollMod(
        actor,
        { kind: "custom", id },
        { kind: "collection", collection: "customSkills", key: id },
        entry.characteristic,
        entry.group,
        changes,
      ),
    };
  });

/**
 * 消費した技能ポイント。
 *
 * カスタム技能も同じ表で数える。ベース技能はレベルを持たないので呼び出し側が除いてある。
 * エクストラ技能はコストが倍なので、`calculateTotalSkillPoints` の約束どおり
 * 全体と ex の両方に入れて2回数えさせる。
 */
const sumSkillPoints = (
  skills: Record<string, SkillRow>,
  customSkills: CustomSkillRow[],
): number => {
  const all = [...Object.values(skills), ...customSkills];

  return calculateTotalSkillPoints(
    all,
    all.filter((skill) => skill.isExtra),
  );
};

/** Lvの段。修得レベルぶんだけ塗る */
const buildPips = (level: number): boolean[] =>
  Array.from({ length: SKILL_LEVEL_MAX }, (_, index) => index < level);

/**
 * 閲覧モードの系統ごとの枠を組む。
 *
 * 系統（技能グループ）を見出しにして、修得技能を先、基本技能を後に並べる。DLに
 * 「〈観察眼〉か〈＊知覚〉で」と言われたとき、代わりに振れる技能が同じ枠の中に揃う。
 * 修得技能が先なのは、同じ系統なら修得しているほうを振るのがふつうだから。
 *
 * 未修得の技能は出さない。行を1つも持たない系統は枠ごと落とす（NPCは基本技能も
 * 選んだものしか出さないので、空の系統ができる）。
 *
 * @param shownBaseSkills 出す基本技能のキー。渡さなければ全件
 */
const buildSkillGroups = (
  changes: AttributedChange[],
  skills: Record<string, SkillRow>,
  baseSkills: BaseSkillRow[],
  customSkills: CustomSkillRow[],
  shownBaseSkills?: ReadonlySet<string>,
): SkillGroupSection[] => {
  // 同じ能力値のアイコンは何行にも出るので、能力値ごとに1回だけ組む
  const characteristicMods = new Map<string, ScopeMod | null>();
  const characteristicMod = (key: string): ScopeMod | null => {
    if (!characteristicMods.has(key)) {
      characteristicMods.set(key, buildCharacteristicMod(changes, key));
    }
    return characteristicMods.get(key) ?? null;
  };

  const toRow = (
    row: SkillRow | BaseSkillRow | CustomSkillRow,
    ref: Pick<SkillPlayRow, "rollType" | "skillKey" | "itemId">,
    level: number | null,
  ): SkillPlayRow => ({
    ...ref,
    mark: row.mark,
    name: row.nameLabel,
    level,
    pips: level === null ? [] : buildPips(level),
    rollMod: row.rollMod,
    characteristicIcon: row.characteristicIcon,
    characteristicMod: characteristicMod(row.characteristic),
  });

  // 系統ごとに、修得技能と基本技能を別々に溜めてから繋ぐ
  const learned = new Map<string, SkillPlayRow[]>();
  const base = new Map<string, SkillPlayRow[]>();
  const push = (bucket: Map<string, SkillPlayRow[]>, group: string, row: SkillPlayRow): void => {
    bucket.set(group, [...(bucket.get(group) ?? []), row]);
  };

  for (const [key, { group }] of typedEntries(CONFIG.EMOKLORE.skills)) {
    const row = skills[key];
    if (!row || row.level <= 0) continue;
    push(learned, group, toRow(row, { rollType: "skill", skillKey: key, itemId: "" }, row.level));
  }
  for (const row of baseSkills) {
    if (shownBaseSkills && !shownBaseSkills.has(row.key)) continue;
    push(
      base,
      row.group,
      toRow(row, { rollType: "base-skill", skillKey: row.key, itemId: "" }, null),
    );
  }
  for (const row of customSkills) {
    const ref = { rollType: "custom-skill", skillKey: "", itemId: row.id } as const;
    // ベース区分は修得の概念が無いので、レベルによらず常に出す
    if (row.isBase) push(base, row.group, toRow(row, ref, null));
    else if (row.level > 0) push(learned, row.group, toRow(row, ref, row.level));
  }

  const sections: SkillGroupSection[] = typedEntries(CONFIG.EMOKLORE.skillGroups).map(
    ([key, { label }]) => ({
      key,
      label,
      mod: buildScopeMod(changes, { kind: "collection", collection: "skillGroups", key }),
      rows: [...(learned.get(key) ?? []), ...(base.get(key) ?? [])],
    }),
  );
  // どの系統にも属さないカスタム技能は、最後の枠にまとめる。系統の効果を受けないので
  // 見出しに色が付くことも無い
  sections.push({
    key: "",
    label: _loc("EMOKLORE.Sheet.character.UngroupedSkills"),
    mod: null,
    rows: [...(learned.get("") ?? []), ...(base.get("") ?? [])],
  });

  return sections.filter((section) => section.rows.length > 0);
};

/**
 * 編集モードの系統ごとの区切りを組む。
 *
 * 閲覧モードと同じ系統の順で、組込技能を先、カスタム技能を後に並べる。閲覧と違って
 * 未修得の技能も全件出す（レベルを付ける場所なので）。組込の基本技能は編集する項目が
 * 無いので出ない。カスタム技能は編集・削除の口が要るので、ベース区分も含めて出す。
 */
const buildSkillEditGroups = (
  skills: Record<string, SkillRow>,
  customSkills: CustomSkillRow[],
): SkillEditGroup[] => {
  const sections: SkillEditGroup[] = typedEntries(CONFIG.EMOKLORE.skillGroups).map(
    ([key, { label }]) => ({
      key,
      label,
      skills: typedEntries(CONFIG.EMOKLORE.skills).flatMap(([skillKey, { group }]) => {
        const row = skills[skillKey];
        return group === key && row ? [{ key: skillKey, row }] : [];
      }),
      customSkills: customSkills.filter((skill) => skill.group === key),
    }),
  );
  sections.push({
    key: "",
    label: _loc("EMOKLORE.Sheet.character.UngroupedSkills"),
    skills: [],
    customSkills: customSkills.filter((skill) => skill.group === ""),
  });

  return sections.filter((section) => section.skills.length > 0 || section.customSkills.length > 0);
};

/**
 * 技能タブ。
 *
 * 閲覧モードは系統ごとの枠（`skillGroups`）、編集モードは系統で区切った1本のリスト
 * （`skillEditGroups`）を描く。使わない側は組まない
 *
 * @param shownBaseSkills 閲覧モードに出す基本技能のキー。渡さなければ全件（NPCだけが絞る）
 */
export const buildSkillsContext = (
  actor: CharacterLikeActor,
  { isPlay, shownBaseSkills }: { isPlay: boolean; shownBaseSkills?: ReadonlySet<string> },
): SkillsContext => {
  // 効果のchangeは行をまたいで同じものを見るので、1描画で1回だけ集める
  const changes = collectModifierChanges(actor);
  const skills = buildSkills(actor, changes);
  const baseSkills = buildBaseSkills(actor, changes);
  const customSkills = buildCustomSkills(actor, changes);
  // ベース技能はレベルを持たないので技能ポイントを消費しない
  const leveled = customSkills.filter((skill) => !skill.isBase);

  return {
    baseSkills,
    skillEditGroups: isPlay ? [] : buildSkillEditGroups(skills, customSkills),
    skillGroups: isPlay
      ? buildSkillGroups(changes, skills, baseSkills, customSkills, shownBaseSkills)
      : [],
    skillPointRemaining: SKILL_POINT_MAX - sumSkillPoints(skills, leveled),
    skillPointMax: SKILL_POINT_MAX,
  };
};
