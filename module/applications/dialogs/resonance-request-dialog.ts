import { systemPath } from "../../constants";
import type { ResonanceRequestState } from "../../data/messages/resonance-request";
import { normalizeIntensity } from "../../rules/resonance-roll";
import { resolveActingActors } from "../../utils/targets";
import { buildEmotionTags } from "../helpers";
import {
  loadEmotionFieldPartials,
  pickEmotionsInto,
  readEmotions,
  removeEmotionFrom,
} from "./emotion-field";
import { fieldOf, numberOf, promptForm } from "./form";

const TEMPLATE = systemPath("templates/apps/resonance-request.hbs");

/**
 * DLが共鳴判定・憑依判定の要求内容を決める。
 *
 * キャンセルされた場合は null を返す。`preset` は怪異シートが共鳴プリセット
 * （強度・上昇値・感情・共鳴表）を差し込む導線。
 *
 * 対象は選択中のトークンから拾って焼き込む。ここで焼くのは表示のためで、押せる相手を
 * 絞るためではない（カードは全員に配られ、各自が自分のアクターで振る）。
 */
export async function promptResonanceRequest(
  preset: Partial<ResonanceRequestState> = {},
): Promise<ResonanceRequestState | null> {
  const emotions = preset.emotions ?? [];
  await loadEmotionFieldPartials();
  const content = await foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    intensity: preset.intensity ?? 5,
    rise: preset.rise ?? "1",
    emotions: emotions.join(","),
    emotionTags: buildEmotionTags(emotions),
    possessionMode: preset.possessionMode ?? false,
  });

  // 押した瞬間の選択を対象として焼き込む。ダイアログを開いている間に選び直されても、
  // カードに出る名前と DL が意図した相手が食い違わないようにするため
  const targets = resolveActingActors()
    .filter((actor) => actor.isCharacter())
    .map((actor) => ({ actorUuid: actor.uuid ?? null, name: actor.name ?? "" }));

  return promptForm({
    title: "EMOKLORE.SkillRequest.ResonanceTitle",
    content,
    okLabel: "EMOKLORE.SkillRequest.Post",
    read: (form) => readInput(form, targets, preset.kaiUuid ?? null),
    actions: {
      pickEmotions: (_event: Event, button: HTMLElement) => pickEmotionsInto(button),
      removeEmotion: (_event: Event, target: HTMLElement) => removeEmotionFrom(target),
    },
  });
}

/**
 * フォームの入力を読む。
 *
 * **ここでは弾かない。** 本体の `_onSubmit` は `(await callback()) ?? button.action` と
 * 書かれており、callback が null を返すと結果が文字列 `"ok"` にすり替わる。
 * 強度は1未満に落とさず、上昇値の式の妥当性はスキーマの検証に任せる。
 */
function readInput(
  form: HTMLFormElement,
  targets: ResonanceRequestState["targets"],
  kaiUuid: string | null,
): ResonanceRequestState {
  return {
    intensity: normalizeIntensity(numberOf(fieldOf(form, "intensity", HTMLInputElement))),
    rise: fieldOf(form, "rise", HTMLInputElement).value.trim(),
    emotions: readEmotions(form),
    forcedMatch: fieldOf(form, "forcedMatch", HTMLSelectElement).value,
    possessionMode: fieldOf(form, "possessionMode", HTMLInputElement).checked,
    targets,
    kaiUuid,
  };
}
