import type { CardActions } from "../../utils/chat-card";
import {
  type ActorTarget,
  actorTargetField,
  diceFormulaField,
  resonantEmotionsField,
} from "../fields";
import { type CardIdentity, ChatCardModel } from "./card-model";

const { ArrayField, BooleanField, DocumentUUIDField, NumberField, StringField } =
  foundry.data.fields;

/**
 * カードに焼き込む要求の内容。スキーマと同じ形。
 *
 * `emotions` が配列なのは、これがカードを**作るとき**の形だから（`SetField` は
 * 配列を受ける）。読み出すときはモデル側の `Set<string>` になる。
 */
export type ResonanceRequestState = {
  intensity: number;
  rise: string;
  emotions: string[];
  forcedMatch: string;
  possessionMode: boolean;
  targets: ActorTarget[];
  kaiUuid: string | null;
};

const defineResonanceRequestSchema = () => ({
  // 強度（判定値）。シナリオ独自のパラメータ連動で変わるので都度入力する
  intensity: new NumberField({ required: true, integer: true, min: 1, initial: 5 }),

  // 成功時の〈∞共鳴〉上昇量。ダイス式も受ける（公式シナリオに 上昇1D3 の例）。
  // 憑依判定では読まない（成否によらず固定+1）
  rise: diceFormulaField("1"),

  // DLが指定する共鳴感情。空なら感情の指定なし。《怪異》は複数持つので複数受ける
  emotions: resonantEmotionsField(),

  // マッチングのGM強制。空なら感情から自動で決める。シナリオが「強制的に全員、
  // 振るダイスの数が倍になる」と指定するケースがある
  forcedMatch: new StringField({
    required: true,
    blank: true,
    initial: "",
    choices: ["", "none", "root", "completely"],
  }),

  // 憑依判定モード。上昇値は固定+1（成否不問）、ハウリングは起きない
  possessionMode: new BooleanField({ required: true, initial: false }),

  // 振ってほしい相手。空なら全共鳴者。表示だけで、押せる相手は絞らない
  targets: new ArrayField(actorTargetField()),

  // 判定の出どころの怪異。ハウリングでどの共鳴表を引くかをここから辿る
  kaiUuid: new DocumentUUIDField({ type: "Actor", nullable: true, initial: null }),
});

/**
 * DLからの共鳴判定・憑依判定の要求。
 *
 * 判定要求カード（`skillRequest`）と同じく**出したら変わらない**。本体は作成者にしか
 * OWNER を返さないので、PLは更新できない。各自の結果は別のメッセージとして出る。
 *
 * ボタンのハンドラは持たない。判定と共鳴値の更新を駆動するので `applications/` 側に置き、
 * `emoklore.ts` の init が `ACTIONS` へ登録する（code-design.md「層とimportの方向」）。
 */
export class ResonanceRequestModel extends ChatCardModel {
  declare intensity: number;
  declare rise: string;
  declare emotions: Set<string>;
  declare forcedMatch: string;
  declare possessionMode: boolean;
  declare targets: ActorTarget[];
  declare kaiUuid: string | null;

  static override CARD: CardIdentity = {
    root: ".em-resonance-request",
    type: "resonanceRequest",
  };

  /** カードのボタン。`data-action` の値と対応する。モジュールはここに足せる */
  static override ACTIONS: CardActions<ResonanceRequestModel> = {};

  static override defineSchema() {
    return defineResonanceRequestSchema();
  }
}
