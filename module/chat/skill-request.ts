/**
 * DLからの判定要求カードの組み立て。
 *
 * 出したら変わらないカードなので、状態は作成時に焼き込むだけ。各PLの判定結果は
 * 別のメッセージとして出る（カードはPLから更新できない）。判定を振るのは
 * `applications/requests.ts` の担当。
 */

import { systemPath } from "../constants";
import type { RequestedSkill, SkillRequestState } from "../data/messages/skill-request";
import { formatRequirement } from "../utils/requirement";
import { describeSkillLabel } from "../utils/skill";
import { resolveSkillRef } from "../utils/skill-ref";
import { createCardMessage } from "./message";

const TEMPLATE = systemPath("templates/chat/skill-request.hbs");

/** カードに並べる技能1つぶん。`kind` と `key` はボタンの dataset に載せる */
export type RequestedSkillRow = RequestedSkill & { label: string };

/**
 * 要求された技能の表示名を引く。「＊知覚」「★霊感」のように印を頭に付ける。
 *
 * 引けないキーはキーそのものを出す。黙って行を落とすと、DLの指定が消えたのか元から
 * 無かったのかが卓から見て分からなくなる。
 */
const describeRequestedSkill = ({ kind, key }: RequestedSkill): RequestedSkillRow => {
  const ref = resolveSkillRef({ kind, key });
  return { kind, key, label: ref ? describeSkillLabel(ref).markedLabel : key };
};

/** 判定要求カードのHTMLを組み立てる */
const renderSkillRequestCard = (state: SkillRequestState): Promise<string> =>
  foundry.applications.handlebars.renderTemplate(TEMPLATE, {
    skills: state.skills.map(describeRequestedSkill),
    requirement: formatRequirement(state.requiredSuccess),
    bonus: state.bonus,
    successMod: state.successMod,
    note: state.note,
  });

/**
 * DLからの判定要求をチャットに流す。
 *
 * **チャット欄のモード選択には追従しない。** 振ってほしい相手に届かないと機能しない
 * カードで、DLが「GMのみ」のまま出すと誰にも届かないのに自分には見えているので気づけない。
 */
export async function createSkillRequestMessage(
  request: SkillRequestState,
): Promise<ChatMessage | undefined> {
  return createCardMessage({
    type: "skillRequest",
    system: request,
    content: await renderSkillRequestCard(request),
  });
}
