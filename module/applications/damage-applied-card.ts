/**
 * ダメージ適用の結果カードのボタンのハンドラ。登録は `emoklore.ts` の init が
 * `DamageAppliedModel.ACTIONS` へ行う。
 */

import type { DamageAppliedModel } from "../data/messages/damage-applied";
import { fetchActor } from "../utils/documents";

/**
 * 境界の案内から状態を付与する。付与だけで、外すのはトークンのHUDから。
 *
 * 権限が無ければ付与できない（ActiveEffect の作成をサーバが検査する）。
 * ダメージ適用のようなGM委譲はせず警告に留める。押すのはほぼDLで、
 * 必要になったら documents/queries.ts にクエリを1種足せば委譲できる。
 */
export async function applyStatus(this: DamageAppliedModel, button: HTMLElement): Promise<void> {
  const { statusId, actorUuid } = button.dataset;
  if (!statusId || !actorUuid) return;

  const actor = await fetchActor(actorUuid);
  if (!actor) {
    ui.notifications?.warn("EMOKLORE.ChatMessage.Common.ActorMissing", { localize: true });
    return;
  }
  if (!actor.isOwner) {
    ui.notifications?.warn("EMOKLORE.ChatMessage.damageApplied.NoPermission", { localize: true });
    return;
  }

  await actor.toggleStatusEffect(statusId, { active: true });

  // カードの見た目は変わらないので、付いたことだけ通知で返す
  ui.notifications?.info("EMOKLORE.ChatMessage.damageApplied.StatusApplied", {
    format: {
      name: actor.name,
      status: _loc(CONFIG.statusEffects[statusId]?.name ?? ""),
    },
  });
}
