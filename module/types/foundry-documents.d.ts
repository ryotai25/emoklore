import type { MessageMode } from "../chat/message";
import type { EmokloreActor } from "../documents/actor";

// 本体のドキュメントのうち、型に出てこないメンバーを補う。
//
// スキーマ由来の値は `defineSchema` から実行時に生え、mixin 越しの継承は本体JSDocの
// ジェネリクスで途切れるので、どちらも本体の型には出ない。**使うものだけを、本体の
// 定義で確かめてから足す。** 宣言は実体と突き合わされないので、違っていても型検査は通る
// （本体を上げたときは見直すこと）。

// isGM: common/documents/user.mjs ／ query・targets: client/documents/user.mjs
// character: common/documents/user.mjs の defineSchema
declare module "@client/documents/user.mjs" {
  export default interface User {
    readonly isGM: boolean;
    character: EmokloreActor | null;
  }
}

// common/documents/active-effect.mjs の defineSchema。changes は ActiveEffectTypeDataModel が持つ
declare module "@client/documents/active-effect.mjs" {
  export default interface ActiveEffect {
    name: string;
    disabled: boolean;
    sort: number;
    system: { changes: { key: string; type: string; phase: string; value: unknown }[] };
  }
}

// common/documents/chat-message.mjs の defineSchema
declare module "@client/documents/chat-message.mjs" {
  export default interface ChatMessage {
    type: string;
    system: object;
    content: string;
    flavor: string;
    whisper: string[];
    rolls: foundry.dice.Roll[];
  }
}

declare module "@client/documents/actor.mjs" {
  export default interface Actor {
    name: string;
  }
}

// 盤面のグループとレイヤーは client/canvas/board.mjs が defineProperty で足す。
// トークンレイヤーは canvas の準備が済むまで無い
declare module "@client/canvas/board.mjs" {
  export default interface Canvas {
    tokens?: foundry.canvas.layers.TokenLayer;
  }
}

// 置けるものの型は `static documentName = "Token"` で決まるが、基底の PlaceableObject のまま出る
declare module "@client/canvas/layers/tokens.mjs" {
  export default interface TokenLayer {
    readonly controlled: foundry.canvas.placeables.Token[];
  }
}

declare module "@client/documents/item.mjs" {
  export default interface Item {
    sort: number;
  }
}

declare module "@client/helpers/client-settings.mjs" {
  export default interface ClientSettings {
    get(namespace: "core", key: "messageMode"): MessageMode;
  }
}

// 本体は label を options から動的に載せる（common/data/fields.mjs の `_defaults`）
declare module "@common/data/fields.mjs" {
  export interface DataField {
    label: string;
  }
}
