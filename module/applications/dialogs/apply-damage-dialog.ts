import { createRollMessage } from "../../chat/message";
import { systemPath } from "../../constants";
import { resolveSkillRef, type SkillRef } from "../../data/character-like";
import type { EmokloreActor } from "../../documents/actor";
import { normalizeReduction } from "../../rules/weapon-damage";
import { buildSkillRefGroups, parseSkillRefValue } from "../../utils/skill";
import { fieldOf, formOf, promptForm } from "./form";

export type DamageReductionInput = {
  reduction: number;
  /** 防具の上書き値。全チェックのままなら送らず、既定（装備合計を自動で）に任せる */
  armor?: number | undefined;
};

const TEMPLATE = systemPath("templates/apps/apply-damage.hbs");

/**
 * 防御判定の既定。ルールブックの防御の例示が〈耐久〉。
 *
 * 候補は通常技能と基本技能の全件を出す（`buildSkillRefGroups`）。ルールブックの防御は
 * 「〈耐久〉などの技能」で、どれを認めるかはDL裁量なので、こちらで絞るとルールの発明になる。
 * カスタム技能は対象アクターの所持アイテム依存なので、必要になったら足す。
 */
const DEFAULT_DEFENSE_SKILL = "skill:endurance";

/**
 * 軽減値を尋ねる。キャンセルされた場合は null を返す。
 *
 * 回避の成立（回避の成功数が攻撃の成功数以上なら無効化）は成功数の見比べで決まるので、
 * 参考に攻撃成功数を出し、成立していたらキャンセルで適用をやめてもらう。
 * リアクション専念の軽減2倍や回避回数の管理は自動化しない（DL裁量。注記の表示まで）。
 */
export async function promptDamageReduction({
  amount,
  successCount,
  targets,
}: {
  amount: number;
  successCount: number | null;
  targets: EmokloreActor[];
}): Promise<DamageReductionInput | null> {
  // 防御判定のショートカットと防具のチェックは対象1体のときだけ。複数の対象は
  // 各自の軽減・装備が別々で、1つの入力に流し込めない（1体ずつ適用してもらう）
  const defender = targets.length === 1 ? (targets[0] ?? null) : null;
  const armorPieces = defender ? listEquippedArmor(defender) : [];

  const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    summary: _loc("EMOKLORE.ApplyDamage.Summary", {
      target: defender?.name ?? _loc("EMOKLORE.ApplyDamage.TargetCount", { count: targets.length }),
      damage: amount,
      successCount: successCount ?? "?",
    }),
    multipleTargets: !defender,
    // 技能判定を持つのは共鳴者・人間NPCだけ。怪異が対象なら防御判定は振れない
    canRollDefense: !!defender?.isCharacterLike(),
    defenseSkillGroups: buildSkillRefGroups(DEFAULT_DEFENSE_SKILL),
    armorPieces,
    hasArmorChoices: armorPieces.length > 0,
  });

  return promptForm({
    title: "EMOKLORE.ApplyDamage.Title",
    content,
    okLabel: "EMOKLORE.ChatMessage.attack.Apply",
    read: readInput,
    actions: {
      rollDefense: (_event: Event, button: HTMLElement) => rollDefense(defender, button),
    },
  });
}

/** 防御判定を振ってチャットに流し、成功数を軽減値の入力へ書き込む */
async function rollDefense(defender: EmokloreActor | null, button: HTMLElement): Promise<void> {
  // 対象が複数か技能判定を持たないときは fieldset ごと disabled にしていて、ここには来ない
  if (!defender?.isCharacterLike()) return;

  const form = formOf(button);
  const selected = fieldOf(form, "defenseSkill", HTMLSelectElement).value;
  const ref = parseSkillValue(selected);
  if (!ref) return;

  // 連打で二重に振らせない。カードのボタンと同じ扱い
  const el = button instanceof HTMLButtonElement ? button : null;
  if (el) el.disabled = true;
  try {
    // buildSkillRoll が解決したモードをそのまま渡す。評価時とカード作成時で
    // 別々に読むと blind が食い違う
    const { roll, flavor, messageMode } = await defender.buildSkillRoll(ref);
    await createRollMessage({ actor: defender, flavor, roll }, { messageMode });
    fieldOf(form, "reduction", HTMLInputElement).value = String(
      normalizeReduction(roll.successCount),
    );
  } finally {
    if (el) el.disabled = false;
  }
}

/** select の値（`skill:endurance` / `base:athletic`）を検証して SkillRef へ */
function parseSkillValue(value: string): SkillRef | null {
  const { kind, key } = parseSkillRefValue(value);

  return resolveSkillRef(key, { base: kind === "base" });
}

/** チェックボックス1つぶんの防具。value に防御力を持たせ、readInput が合計する */
type ArmorPieceContext = { defense: number; label: string };

/** 対象の装備中防具。部位の条件が書いてあれば添えて、外すかの判断材料にする */
function listEquippedArmor(defender: EmokloreActor): ArmorPieceContext[] {
  return [...defender.items]
    .filter((item) => item.isArmor())
    .filter((item) => item.system.equipped)
    .map((item) => ({
      defense: item.system.defense,
      label: _loc(
        item.system.coverage
          ? "EMOKLORE.ApplyDamage.ArmorPieceWithCoverage"
          : "EMOKLORE.ApplyDamage.ArmorPiece",
        { name: item.name, defense: item.system.defense, coverage: item.system.coverage },
      ),
    }));
}

function readInput(form: HTMLFormElement): DamageReductionInput {
  const reduction = fieldOf(form, "reduction", HTMLInputElement).valueAsNumber;

  // callback が null/undefined を返すと本体が "ok" 文字列にすり替える
  // （create-skill-dialog.ts と同じ罠）。必ずオブジェクトを返し、未入力は0に倒す
  const input: DamageReductionInput = { reduction: normalizeReduction(reduction) };

  // 防具のチェックが1つでも外れていたら、チェック済みの合計で上書きする。
  // 全チェックのままなら送らず、既定の「装備合計を自動で」に任せる
  // （ActiveEffect で system.armor を修正している場合と食い違わせないため）
  const pieces = [...form.querySelectorAll<HTMLInputElement>('input[name="armorPiece"]')];
  if (pieces.length > 0 && pieces.some((box) => !box.checked)) {
    input.armor = pieces.reduce((sum, box) => (box.checked ? sum + Number(box.value) : sum), 0);
  }

  return input;
}
