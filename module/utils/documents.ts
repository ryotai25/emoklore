/**
 * 本体のドキュメントを、このシステムの実装クラスとして絞り込む。
 *
 * `CONFIG.Actor.documentClass` と `CONFIG.Item.documentClass` を差し替えているので、
 * 実行時の Actor / Item は必ず実装クラスになる。本体の型は基底のままなので、
 * どちらかであることを確かめて型を付け直す。
 */

import type { EmokloreActor } from "../documents/actor";
import type { EmokloreItem } from "../documents/item";

export const isActorDocument = (doc: unknown): doc is EmokloreActor => doc instanceof Actor;

export const isItemDocument = (doc: unknown): doc is EmokloreItem => doc instanceof Item;

/** UUIDからアクターを引く。消えている場合と、アクター以外を指している場合は null */
export const fetchActor = async (uuid: string): Promise<EmokloreActor | null> => {
  const doc = await foundry.utils.fromUuid(uuid);

  return isActorDocument(doc) ? doc : null;
};
