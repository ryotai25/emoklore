// 検証・採取が作ったものの印と、その掃除。
//
// 印は作るたびに手で付けず、作成のフックで全部に付ける。カードは判定やダメージ適用の
// 副産物として出てくるので、作る側に任せると必ず付け忘れる。
import type { Page } from "./cdp.ts";

/** ドキュメントのフラグとして付ける印 */
export type Mark = { scope: string; key: string };

/** 印を付ける種別。掃除もここにあるものを見る */
const MARKED_TYPES = ["ChatMessage", "Combat", "Actor", "Item", "RollTable", "Scene"];

/** 掃除に使う分だけのドキュメント。本体の型では種別ごとに形が揃わない */
type Sweepable = {
  id: string;
  name?: string;
  getFlag: (scope: string, key: string) => unknown;
};

/**
 * ここから先にこのページが作るワールドのドキュメントに、印を付ける。
 *
 * 付くのは作成の時点なので、途中で落ちても印の無いものは残らない。
 */
export const markCreated = (page: Page, mark: Mark) =>
  page.eval(
    (flag, types) => {
      for (const type of types) {
        Hooks.on(`preCreate${type}`, (doc: foundry.abstract.Document) => {
          // アクターの持ち物などは親ごと消えるので、付けるのは親だけでよい
          if (doc.parent) return;
          doc.updateSource({ flags: { [flag.scope]: { [flag.key]: true } } });
        });
      }
      return true;
    },
    mark,
    MARKED_TYPES,
  );

/**
 * 印の付いたものを消し、消したものの一覧を返す。作る前と終わりの両方で呼ぶ。
 *
 * 途中で止めると後始末まで届かないので、作る前にも要る。残ったまま作ると同名の
 * アクターが並び、どちらを見ているのか分からなくなる。
 *
 * **消すのは印か接頭辞を持つものだけ。** ワールドに元からあるデータは巻き込まない。
 */
export const sweepMarked = (page: Page, mark: Mark, prefix: string | null = null) =>
  page.eval(
    async (flag, types, tag) => {
      const isOurs = (doc: Sweepable) =>
        doc.getFlag(flag.scope, flag.key) === true ||
        (tag !== null && doc.name?.startsWith(tag) === true);

      const removed: string[] = [];
      for (const type of types) {
        const docs = game.collections.get(type)!.contents as Sweepable[];
        const ids = docs.filter(isOurs).map((doc) => doc.id);
        if (ids.length === 0) continue;
        await foundry.utils.getDocumentClass(type)!.deleteDocuments(ids);
        removed.push(`${type} ${ids.length}件`);
      }
      return removed;
    },
    mark,
    MARKED_TYPES,
    prefix,
  );
