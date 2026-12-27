// 検証だけが使う、本体の型に出てこないメンバー。module/types/foundry-documents.d.ts と同じ扱いで、
// 使うものだけを本体の定義で確かめてから足す
export {};

// common/documents/scene.mjs の defineSchema
declare module "@client/documents/scene.mjs" {
  export default interface Scene {
    name: string;
  }
}

// 置けるものの型は `static documentName = "Token"` で決まるが、基底の PlaceableObject のまま出る
declare module "@client/canvas/layers/tokens.mjs" {
  export default interface TokenLayer {
    readonly placeables: foundry.canvas.placeables.Token[];
  }
}
