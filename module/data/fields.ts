/**
 * 複数のスキーマが同じ形で持つフィールド。
 *
 * 対応する `declare` の型と1対1で向き合う場所を1つにするため、定義はここに寄せる
 * （docs/code-design.md「DataModelのスキーマ」）。
 */

import { resonantEmotions } from "../config/resonant-emotions";

const { DocumentUUIDField, SchemaField, SetField, StringField } = foundry.data.fields;

/**
 * ダイス式。空は許す（「式なし」の意味）。
 *
 * 怪異のダメージ式にある `@success` は、本体の validate が @参照を1に置き換えて
 * 評価するのでそのまま通る（差し替えは `rules/kai-attack.ts` が行う）。
 */
export const diceFormulaField = (initial = "") =>
  new StringField({
    required: true,
    blank: true,
    initial,
    // 妥当なら undefined を返す。true を返すと後続のバリデータが飛ばされる
    // （common/data/fields.mjs の DataField#validators を参照）。
    // 空文字は本体が blank を見て先に通すので、ここには来ない
    validate: (value: unknown) =>
      typeof value === "string" && !foundry.dice.Roll.validate(value) ? false : undefined,
    validationError: "is not a valid dice formula",
  });

/** 共鳴感情の集合。保存するのは感情キーで、ラベルは CONFIG.EMOKLORE から引く */
export const resonantEmotionsField = () =>
  new SetField(
    new StringField({
      required: true,
      blank: false,
      choices: Object.keys(resonantEmotions),
    }),
  );

/** カードに載せるアクター1体ぶん。アクターを消したあとも読めるよう名前を焼き込む */
export type ActorTarget = {
  actorUuid: string | null;
  name: string;
};

/** `ActorTarget` のスキーマ */
export const actorTargetField = () =>
  new SchemaField({
    actorUuid: new DocumentUUIDField({ type: "Actor", nullable: true, initial: null }),
    name: new StringField({ required: true, blank: true, initial: "" }),
  });
