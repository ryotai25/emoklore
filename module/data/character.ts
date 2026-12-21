import type { ResonantEmotionKey } from "../config/resonant-emotions";
import { normalizeResonance } from "../rules/derived-values";
import type { OwnedEmotions } from "../rules/emotion-match";
import type { ModifierSet } from "../rules/types";
import { CharacterLikeDataModel, defineResourcesSchema } from "./character-like";
import { resonantEmotionsField } from "./fields";

const { HTMLField, SchemaField, StringField } = foundry.data.fields;

/**
 * 共鳴者（PC）のデータモデル。
 *
 * 能力値・技能・派生値・技能判定の一式は `CharacterLikeDataModel` が持つ（人間NPCと共有）。
 * ここに足すのは共鳴者だけの持ち物 — 共鳴値・共鳴感情（表/裏/ルーツ）・経歴。
 */
export class CharacterDataModel extends CharacterLikeDataModel {
  // 共鳴値を足したリソース。hp/mp は基底と同形
  declare resources: {
    hp: { value: number; max: number };
    mp: { value: number; max: number };
    resonance: { value: number; max: number; mod: ModifierSet };
  };

  /** 名前のふりがな。名前そのものは Document 側が持つので、読みだけをここに置く */
  declare kana: string;

  declare emotions: {
    surface?: string;
    hidden?: string;
    root?: string;
    acquired: Set<ResonantEmotionKey>;
  };

  declare biography: {
    age?: string;
    gender?: string;
    occupation?: string;
    hometown?: string;
    appearance?: string;
    personality?: string;
    background?: string;
    importantPeople?: string;
    likesAndDislikes?: string;
    note: string;
  };

  static override defineSchema() {
    return {
      ...super.defineSchema(),
      // 共鳴値（〈∞共鳴〉）を足す。基底の hp/mp だけの resources を差し替える
      resources: defineResourcesSchema({ resonance: true }),

      // 名前のふりがな。経歴ではなく名前の一部なので biography には入れない。
      // 取り込み元（キャラクターシート倉庫）はメモ欄に「ふりがな:」の行で持っている
      kana: new StringField(),

      emotions: new SchemaField({
        surface: new StringField(),
        hidden: new StringField(),
        root: new StringField(),

        // 共振や怪異の付与で後から増える枠。3枠と違って枚数が決まらないので Set で持つ。
        // 感情マッチングは3枠とこれを合わせて見る。編集は効果タブの感情ピッカーが行う
        acquired: resonantEmotionsField(),
      }),

      biography: new SchemaField({
        age: new StringField(),
        gender: new StringField(),
        occupation: new StringField(),
        hometown: new StringField(),
        appearance: new StringField(),
        personality: new StringField(),
        background: new StringField(),
        importantPeople: new StringField(),
        likesAndDislikes: new StringField(),
        note: new HTMLField({ required: true, blank: true }),
      }),
    };
  }

  static override LOCALIZATION_PREFIXES = ["EMOKLORE.Actor.character"];

  /**
   * 感情マッチングに渡す形で共鳴感情を集める。
   *
   * 完全一致は表・裏・ルーツ・追加取得の4種すべてを見て、属性一致はルーツだけを見る。
   * 未選択の枠は空文字なので落とす（`resolveEmotionMatch` に空を渡すと、指定なしの
   * 要求と噛み合って偽の一致になる）。
   */
  getOwnedEmotions(): OwnedEmotions {
    const { surface, hidden, root, acquired } = this.emotions;

    return {
      all: [surface, hidden, root, ...acquired].filter((key): key is string => !!key),
      root: root || undefined,
    };
  }

  override prepareDerivedData() {
    super.prepareDerivedData();

    // 共鳴値の下限（1）は共鳴者だけの派生。基底は hp/mp と初速までを見る
    this.resources.resonance.value = normalizeResonance(this.resources.resonance.value);
  }
}
