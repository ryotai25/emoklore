/**
 * 生存リマインダのボタンのハンドラ。登録は `emoklore.ts` の init が
 * `SurvivalReminderModel.ACTIONS` へ行う。
 */

import type { SurvivalReminderModel } from "../data/messages/survival-reminder";
import { fetchActor } from "../utils/documents";

/**
 * 〈生存〉判定を振るショートカット。振るだけで、成否の反映（【死亡】付与など）はしない。
 *
 * 判定を振れる権限が無ければ本体の判定側で弾かれる。ダメージ適用のようなGM委譲はしない。
 */
export async function rollSurvival(
  this: SurvivalReminderModel,
  button: HTMLElement,
): Promise<void> {
  const { actorUuid } = button.dataset;
  if (!actorUuid) return;

  const actor = await fetchActor(actorUuid);
  if (!actor) {
    ui.notifications?.warn("EMOKLORE.ChatMessage.Common.ActorMissing", { localize: true });
    return;
  }

  // 〈＊生存〉は基本技能 survival。〈耐久〉〈根性〉での代用は各自の判断に任せる
  await actor.rollSkill({ kind: "base", key: "survival" });
}
