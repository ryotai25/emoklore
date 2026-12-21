export {};

// CONFIG は本体 config.mjs のモジュール名前空間なので、モジュール拡張でEMOKLOREを追加する
declare module "@client/config.mjs" {
  export let EMOKLORE: import("../config/index").EmokloreConfig;
}

// 本体の System は api を持たない。`game.system.api` を名乗るためにここで足す
// （`module/api.ts` の init が実体を入れる）
declare module "@client/packages/system.mjs" {
  export default interface System {
    api: import("../api").EmokloreApi;
  }
}

// 本体の WorldCollection は DirectoryCollectionMixin(DocumentCollection) を継承するが、mixinの
// 戻り値の型が Collection のメンバーを引き継がない（TypeScript 7.0 までは黙って any になっていた）。
// game.actors.get() などを要素の型ごと使えるように、Collection を継承していることをここで補う
declare module "@client/documents/abstract/world-collection.mjs" {
  export default interface WorldCollection<TDocument>
    extends foundry.utils.Collection<string, TDocument> {}
}
