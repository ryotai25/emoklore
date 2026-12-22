// 検証の足場。チェックの実行と集計、ページ側に仕込む道具。
//
// ページへ送る関数はソースの文字列になるので、モジュールの値は参照できない。
// 本体のクラスやデータモデルは型としてだけ借りる
import type { CharacterDataModel } from "../../../module/data/character";
import type { HowlingDataModel, SkillDataModel } from "../../../module/data/item-models";
import type { KaiDataModel } from "../../../module/data/kai";
import type { ChatCardModel } from "../../../module/data/messages/card-model";
import type { DamageAppliedModel } from "../../../module/data/messages/damage-applied";
import type { HowlingDrawModel } from "../../../module/data/messages/howling-draw";
import type { KaiAttackCardModel } from "../../../module/data/messages/kai-attack-card";
import type { ResonanceOutcomeModel } from "../../../module/data/messages/resonance-outcome";
import type { ResonanceRequestModel } from "../../../module/data/messages/resonance-request";
import type { SkillRequestModel } from "../../../module/data/messages/skill-request";
import type { SurvivalReminderModel } from "../../../module/data/messages/survival-reminder";
import type { WeaponCardModel } from "../../../module/data/messages/weapon-card";
import type { NpcDataModel } from "../../../module/data/npc";
import type { EmokloreRoll } from "../../../module/dice/emoklore-roll";
import type { EmokloreActor } from "../../../module/documents/actor";
import type { EmokloreCombat } from "../../../module/documents/combat";
import type { EmokloreItem } from "../../../module/documents/item";
import type { Page } from "./cdp.ts";

/** 検証関数が返すもの。`detail` は合格なら要約、不合格なら理由 */
export type CheckResult = { ok: boolean; detail?: string | undefined };

export type Check = (name: string, fn: () => Promise<string | undefined>) => Promise<void>;

/** `checks/` の各ファイルが export する形 */
export type CheckModule = {
  title: string;
  run: (context: { page: Page; check: Check }) => Promise<void>;
};

type Outcome = { name: string; ok: boolean; detail?: string | undefined; error?: string };

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** 結果を集めながらチェックを走らせる。1件落ちても続けて、最後にまとめて報告する */
export function createRunner({ log }: { log: (message: string) => void }) {
  const results: Outcome[] = [];

  const check: Check = async (name, fn) => {
    try {
      const detail = await fn();
      results.push({ name, ok: true, detail });
      log(`  ok   ${name}${detail ? ` … ${detail}` : ""}`);
    } catch (error) {
      const message = messageOf(error);
      results.push({ name, ok: false, error: message });
      log(`  NG   ${name}\n       ${message.split("\n").join("\n       ")}`);
    }
  };

  return { check, results };
}

/**
 * ページ側の検証関数は `{ ok, detail }` を返す。ok が false なら detail を理由として投げる。
 *
 * 形が違うものを返したら、それも失敗として扱う。`undefined` を素通りさせると
 * 「検証関数を書き間違えた」が「合格」に化けるため。
 */
export const assertInPage = async <A extends unknown[]>(
  page: Page,
  fn: (...args: A) => CheckResult | Promise<CheckResult>,
  ...args: A
) => {
  const r = await page.eval(fn, ...args);
  if (!r || typeof r !== "object") {
    throw new Error(`検証関数が {ok, detail} を返さなかった: ${JSON.stringify(r)}`);
  }
  if (!r.ok) throw new Error(r.detail ?? "詳細なし");
  return r.detail;
};

type ActorSystems = { character: CharacterDataModel; npc: NpcDataModel; kai: KaiDataModel };

/** モードを切り替えられるシート。mixin が返すクラスの型は外から名指せないので構造で受ける */
export type ModeSheet = foundry.applications.api.ApplicationV2 & {
  isEditMode: boolean;
  isPlayMode: boolean;
  // biome-ignore lint: 本体が決めた静的フィールドの名前
  constructor: { name: string; PARTS: Record<string, unknown> };
};

/**
 * ワールドに保存済みのアイテム・アクター。
 *
 * 本体の型では `id` と `sheet` が null になりうるが、それは未保存のドキュメントと
 * シートの登録が無い種別の話で、検証が触るものには当たらない
 */
type SavedEffect = ActiveEffect & {
  id: string;
  sheet: ModeSheet;
  disabled: boolean;
  system: { changes: { key: string; type: string; phase: string; value: unknown }[] };
};
export type SavedItem = EmokloreItem & {
  id: string;
  sheet: ModeSheet;
  effects: foundry.utils.Collection<string, SavedEffect>;
};
type SavedActor = {
  id: string;
  sheet: ModeSheet;
  effects: foundry.utils.Collection<string, SavedEffect>;
  createEmbeddedDocuments: {
    (documentName: "Item", data: object[]): Promise<SavedItem[]>;
    (documentName: "ActiveEffect", data: object[]): Promise<SavedEffect[]>;
  };
  items: foundry.utils.Collection<string, SavedItem>;
  itemTypes: Record<string, SavedItem[]>;
} & EmokloreActor;

type ItemSystems = { skill: SkillDataModel; howling: HowlingDataModel };

/** 種別まで絞ったアイテム */
export type ItemOf<K extends keyof ItemSystems> = SavedItem & { type: K; system: ItemSystems[K] };

/** 種別まで絞ったアクター */
export type ActorOf<K extends keyof ActorSystems> = SavedActor & {
  type: K;
  system: ActorSystems[K];
};

type CardSystems = {
  weapon: WeaponCardModel;
  kaiAttack: KaiAttackCardModel;
  damageApplied: DamageAppliedModel;
  survivalReminder: SurvivalReminderModel;
  skillRequest: SkillRequestModel;
  resonanceRequest: ResonanceRequestModel;
  resonanceOutcome: ResonanceOutcomeModel;
  howlingDraw: HowlingDrawModel;
};

/** 同梱のコンペンディウムと、その中身 */
type PackDocuments = {
  "emoklore.howling-reactions": SavedItem;
  "emoklore.resonance-tables": foundry.documents.RollTable & {
    uuid: string;
    name: string;
    formula: string;
    replacement: boolean;
    results: foundry.utils.Collection<
      string,
      foundry.documents.TableResult & { documentUuid: string }
    >;
  };
};
type Pack<D> = {
  metadata: { label: string; type: string };
  index: { size: number };
  getDocument: (id: string) => Promise<D>;
};

/** ワールドに保存済みの戦闘。`type` はスキーマ由来で本体の型に出ない */
type SavedCombat = EmokloreCombat & { id: string; type: string };

/** チャットメッセージ。スキーマ由来のメンバーは本体の型に出ないので、使う分だけ補う */
export type Message = ChatMessage & {
  id: string;
  type: string;
  content: string;
  flavor: string;
  whisper: string[];
  blind: boolean;
  speaker: { actor?: string | null; alias?: string };
  rolls: EmokloreRoll[];
};

/** 種別まで絞ったチャットカード */
export type CardOf<K extends keyof CardSystems> = Message & { type: K; system: CardSystems[K] };

/** アクターを置いたトークン。非リンクなら `actor` は合成アクターで、種別は元と同じ */
type TokenOf<A> = foundry.documents.TokenDocument & {
  actor: A;
  object: foundry.canvas.placeables.Token;
};

type ControlledToken = foundry.canvas.placeables.Token & { actor: EmokloreActor | null };

/** `ClientDocumentMixin` 由来とスキーマ由来のメンバーは `User` の型に出ないので補う */
type GameUser = foundry.documents.User & {
  isGM: boolean;
  character: SavedActor | null;
  targets: Set<{ actor: EmokloreActor }>;
};

type Note = { type: string; message: string; expected: boolean };

type WaitOptions = { timeout?: number; interval?: number; label?: string; soft?: boolean };

/** 条件が満たされたときに返る値。偽になる値は待ち続けるので出てこない */
type Settled<T> = Exclude<Awaited<T>, false | 0 | "" | null | undefined>;

declare global {
  interface Window {
    __errs: string[];
    __notes: Note[];
    __unexpectedErrors: () => string[];
    __expectNotesSince: (from: number) => Note[];
    __actor: <K extends keyof ActorSystems>(name: string, type: K) => ActorOf<K>;
    __card: <K extends keyof CardSystems>(id: string | null | undefined, type: K) => CardOf<K>;
    __item: <K extends keyof ItemSystems>(actor: SavedActor, id: string, type: K) => ItemOf<K>;
    /** 同梱のコンペンディウム。本体の型では CompendiumPacks に Collection の口が出てこない */
    __pack: <K extends keyof PackDocuments>(id: K) => Pack<PackDocuments[K]> | undefined;
    __gmIds: () => string[];
    __createActor: <K extends keyof ActorSystems>(
      data: { name: string; type: K } & Record<string, unknown>,
    ) => Promise<ActorOf<K>>;
    __createCombat: () => Promise<SavedCombat>;
    __messages: () => Message[];
    __isCard: <K extends keyof CardSystems>(
      message: Message | undefined,
      type: K,
    ) => message is CardOf<K>;
    __lastDamageCard: () => CardOf<"weapon"> | CardOf<"kaiAttack"> | undefined;
    __user: () => GameUser;
    __tokenOf: <A extends SavedActor>(actor: A) => TokenOf<A> | undefined;
    __controlled: () => ControlledToken[];
    __cardAction: (message: ChatMessage | undefined, action: string) => Promise<void>;
    __modeToggle: (sheet: ModeSheet) => HTMLElement;
    __setMode: (sheet: ModeSheet, mode: string) => Promise<void>;
    __input: (root: ParentNode, name: string) => HTMLInputElement;
    __findUnresolvedKeys: (root: ParentNode) => string[];
    __waitFor: {
      <T>(fn: () => T, options: WaitOptions & { soft: true }): Promise<Settled<T> | undefined>;
      <T>(fn: () => T, options?: WaitOptions): Promise<Settled<T>>;
    };
  }
}

/**
 * ページ側に検証用の道具を仕込む。
 *
 * `__errs` はエラーの記録。console.error も横取りしないと、本体が握り潰した例外
 * （フックの中など）が見えない。
 *
 * `__waitFor` は「条件が満たされるまで待つ」。固定の setTimeout で待つと、待ち時間の
 * 総和がそのまま実行時間になるうえ、遅い環境では足りずに落ちる。条件で待てば
 * 速い環境では即座に進み、遅い環境でも取りこぼさない。
 * `soft: true` なら時間切れで例外にせず undefined を返す。呼び出し側が
 * 「起きなかったこと」を自分の言葉で報告したいときに使う。
 *
 * `__actor` と `__card` は、名前・idと種別から型の付いたドキュメントを引く。種別が
 * 違えば投げるので、型の主張は実体を確かめたうえのものになる。`__messages` `__user`
 * `__tokenOf` `__controlled` は、本体の型に出ないメンバーを補って返すだけの入口。
 *
 * `__input` は name からダイアログの入力欄を引く。無ければ名前を添えて投げる。
 *
 * `__cardAction` はチャットカードのボタンを、DOMを介さずに押す。ハンドラの実体は
 * バンドルの中なので、カードが公開している `ACTIONS`（モジュール向けの拡張点）から引く。
 */
export const installPageHelpers = (page: Page) =>
  page.eval(() => {
    window.__errs = [];
    window.addEventListener("error", (e) =>
      window.__errs.push(String(e.error?.message ?? e.message)),
    );
    window.addEventListener("unhandledrejection", (e) => window.__errs.push(String(e.reason)));
    const original = console.error;
    console.error = (...args) => {
      window.__errs.push(args.map(String).join(" "));
      original(...args);
    };

    // 本体の通知は console にも流れる（notifications.mjs の notify は console=true が既定で、
    // 描画時に console[fn](el.textContent) を呼ぶ）。つまり `ui.notifications.error()` で
    // 正しくユーザーに知らせているだけの場面が、そのままコンソールエラーとして数えられる。
    // 通知を別に記録しておき、エラーの側からは「通知で説明できるもの」を差し引く。
    window.__notes = [];
    const notify = ui.notifications.notify.bind(ui.notifications);
    ui.notifications.notify = (message, type = "info", options = {}) => {
      const text = options?.localize ? game.i18n.localize(String(message)) : String(message);
      window.__notes.push({ type, message: text, expected: false });
      return notify(message, type, options);
    };

    /** 通知で説明のつかないエラーだけを返す。これが空でないなら本当に何かが壊れている */
    window.__unexpectedErrors = () =>
      window.__errs.filter(
        (e) => !window.__notes.some((n) => n.message && e.includes(n.message.trim())),
      );

    /** 意図して出させた通知に印を付ける。総合チェックはこれを見逃す */
    window.__expectNotesSince = (from) => {
      const produced = window.__notes.slice(from);
      for (const n of produced) n.expected = true;
      return produced;
    };

    window.__actor = <K extends keyof ActorSystems>(name: string, type: K) => {
      const actor = game.actors.getName(name) as EmokloreActor | undefined;
      if (actor?.type !== type) throw new Error(`${type} のアクターが無い: ${name}`);
      return actor as ActorOf<K>;
    };

    window.__item = <K extends keyof ItemSystems>(actor: SavedActor, id: string, type: K) => {
      const item = actor.items.get(id);
      if (item?.type !== type) throw new Error(`${type} のアイテムが無い: ${id}`);
      return item as ItemOf<K>;
    };

    window.__pack = <K extends keyof PackDocuments>(id: K) =>
      (game.packs as typeof game.packs & Map<string, Pack<PackDocuments[K]>>).get(id);

    window.__gmIds = () =>
      (game.users.contents as (foundry.documents.User & { id: string; isGM: boolean })[])
        .filter((u) => u.isGM)
        .map((u) => u.id);

    // 本体の create は1件でも配列でもありうる型を返す。オブジェクト1つを渡せば1件が返る
    window.__createActor = async <K extends keyof ActorSystems>(
      data: { name: string; type: K } & Record<string, unknown>,
    ) => (await Actor.implementation.create(data)) as ActorOf<K>;

    window.__createCombat = async () => (await Combat.implementation.create({})) as SavedCombat;

    window.__messages = () => game.messages.contents as Message[];

    window.__isCard = <K extends keyof CardSystems>(
      message: Message | undefined,
      type: K,
    ): message is CardOf<K> => message?.type === type;

    window.__card = (id, type) => {
      const message = game.messages.get(id ?? "") as Message | undefined;
      if (!window.__isCard(message, type)) throw new Error(`${type} のカードが無い: ${id}`);
      return message;
    };

    // ダメージ合計を持つカードはこの2種別だけ（どちらも AttackCardModel）
    window.__lastDamageCard = () =>
      window
        .__messages()
        .filter((m) => window.__isCard(m, "weapon") || window.__isCard(m, "kaiAttack"))
        .findLast((m) => m.system.damageTotal !== null);

    window.__input = (root, name) => {
      const el = root.querySelector(`[name="${name}"]`);
      if (!(el instanceof HTMLInputElement)) throw new Error(`入力欄が無い: ${name}`);
      return el;
    };

    window.__user = () => game.user as GameUser;

    // 本体の型では Scene と Canvas に tokens が出てこない
    window.__tokenOf = <A extends SavedActor>(actor: A) => {
      const scene = game.scenes.active as
        | (foundry.documents.Scene & { tokens: { contents: TokenOf<A>[] } })
        | null;
      return scene?.tokens.contents.find((t) => t.actor?.id === actor.id);
    };

    window.__controlled = () => {
      const board = canvas as { tokens?: { controlled: ControlledToken[] } } | null;
      return board?.tokens?.controlled ?? [];
    };

    /**
     * チャットカードのボタンを、DOMを介さずに押す。
     *
     * ハンドラの実体はバンドルの中なので直接は呼べない。カードのデータモデルが公開して
     * いる `ACTIONS`（`data-action` の値からハンドラを引く表。モジュール向けの拡張点で、
     * 実際のクリックもここを通る）から引いて、モデルに束ねて呼ぶ。
     *
     * 無いアクションを黙って素通りさせない。綴りを間違えたまま「押したつもり」で
     * 先に進むと、何も起きていないのに通ってしまう。
     */
    window.__cardAction = (message, action) => {
      const { system } = message as ChatMessage & { system?: ChatCardModel };
      const cls = system?.constructor as typeof ChatCardModel | undefined;
      const handler = cls?.ACTIONS?.[action];
      if (!system || !handler) throw new Error(`カードのアクションが無い: ${action}`);
      // 基底の ACTIONS は `this` が never。束ねるのは表を持つクラス自身のインスタンスになる。
      // 押した要素は渡さない（対象ごとにボタンが並ぶカードは、ここからは押せない）
      return (handler as (this: ChatCardModel) => Promise<void>).call(system);
    };

    /**
     * 閲覧/編集の切替ボタン。
     *
     * mixin が `_onRender` でウィンドウ枠に足すので、シート本体（`sheet.element`）の
     * 外にある。見つからないまま `?.click()` で流すと「切り替えたつもりで閲覧のまま
     * 検証していた」ことに気付けないので、無ければ投げる。
     */
    window.__modeToggle = (sheet) => {
      const frame = sheet.element.closest(".application") ?? sheet.element.parentElement;
      const button = frame?.querySelector<HTMLElement>("[data-action=toggleMode]");
      if (!button) throw new Error("モード切替ボタンが見つからない");
      return button;
    };

    /**
     * モードを切り替えて、描き直されるまで待つ。
     *
     * `_mode` はクリック直後に変わるが、`render()` は待たれない。フラグだけを見ると
     * 「切り替えたつもりで、まだ前のDOMを数えている」ことになるので、中身が
     * 入れ替わるまで待つ。
     */
    window.__setMode = async (sheet, mode) => {
      const wanted = mode === "edit";
      if (sheet.isEditMode === wanted) return;
      const before = sheet.element.innerHTML;
      window.__modeToggle(sheet).click();
      await window.__waitFor(
        () => sheet.isEditMode === wanted && sheet.element.innerHTML !== before,
        { label: `${mode}モードへの切り替え` },
      );
    };

    /**
     * 画面に出てしまっている未解決の翻訳キーを拾う。
     *
     * `game.i18n.localize` は引けなかったキーをそのまま返すので、`lang/ja.json` に
     * 無いキーは画面に "EMOKLORE.Foo.bar" と出る。`check:lang` は ja/en の突き合わせ
     * しかしないため、片方から消えた・綴りを間違えた場合はここでしか気付けない。
     *
     * テキストだけでなく placeholder なども見る（キーが属性側に出ることがある）。
     * `data-tooltip` は本体が表示のたびに解決するので、生キーが入っていて正しい。
     */
    window.__findUnresolvedKeys = (root) => {
      const found = new Set<string>();
      const scan = (text: string | null) => {
        for (const m of String(text ?? "").matchAll(/EMOKLORE\.[A-Za-z0-9._]+/g)) found.add(m[0]);
      };
      for (const node of root.querySelectorAll("*")) {
        for (const child of node.childNodes) {
          if (child.nodeType === Node.TEXT_NODE) scan(child.textContent);
        }
        for (const attr of ["placeholder", "title", "aria-label", "label", "alt"]) {
          if (node.hasAttribute(attr)) scan(node.getAttribute(attr));
        }
      }
      return [...found];
    };

    window.__waitFor = async (
      fn,
      { timeout = 8000, interval = 25, label = "", soft = false } = {},
    ) => {
      const started = Date.now();
      for (;;) {
        const value = await fn();
        if (value) return value;
        if (Date.now() - started > timeout) {
          if (soft) return undefined;
          throw new Error(`待機が時間切れ（${timeout}ms）: ${label}`);
        }
        await new Promise((r) => setTimeout(r, interval));
      }
    };
    return true;
  });

/**
 * ダイスを固定する。
 *
 * 本体は `CONFIG.Dice.randomUniform` を差し替え可能にしており、出目は
 * `mapRandomFace(u) = ceil((1 - u) * 面数)` で決まる（`client/dice/terms/dice.mjs`）。
 * 固定しないと「攻撃が外れたのでダメージが振れない」を不具合と区別できず、
 * 実行ごとに結果が変わる検証になってしまう。
 */
export const pinDice = (page: Page, u: number) =>
  page.eval((value) => {
    CONFIG.Dice.randomUniform = () => value;
    return true;
  }, u);

export const DICE = {
  /** 出目1。エモクロアではクリティカルなので必ず成功する */
  alwaysHit: 0.999,
  /** 出目が面数そのもの。d10ならファンブルで必ず失敗する */
  alwaysMiss: 0,
};
