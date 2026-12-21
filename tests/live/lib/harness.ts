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

/** シートのモード */
export type Mode = "play" | "edit";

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
  blind: boolean;
  speaker: { actor?: string | null; alias?: string };
};

/** 種別まで絞ったチャットカード */
export type CardOf<K extends keyof CardSystems> = Message & { type: K; system: CardSystems[K] };

/** アクターを置いたトークン。非リンクなら `actor` は合成アクターで、種別は元と同じ */
type TokenOf<A> = foundry.documents.TokenDocument & {
  actor: A;
  object: foundry.canvas.placeables.Token;
};

type Note = { type: string; message: string; expected: boolean };

type App = foundry.applications.api.ApplicationV2;

/** 判定とダメージを1枚で受けるカード（AttackCardModel） */
type AttackKind = "weapon" | "kaiAttack";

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
    __user: () => foundry.documents.User;
    /** 判定のロール。本体の型は Roll 止まりなので、クラスを確かめて返す */
    __roll: (message: ChatMessage | undefined) => EmokloreRoll;
    __tokenOf: <A extends SavedActor>(actor: A) => TokenOf<A> | undefined;
    __controlled: () => foundry.canvas.placeables.Token[];
    __cardAction: (message: ChatMessage | undefined, action: string) => Promise<void>;
    __modeToggle: (sheet: ModeSheet) => HTMLElement;
    __setMode: (sheet: ModeSheet, mode: Mode) => Promise<void>;
    /** シートが閉じていれば開き、モードを揃える */
    __openSheet: <S extends ModeSheet>(sheet: S, mode?: Mode) => Promise<S>;
    /** `act` で新しく開いたアプリを、クラス名の一部で待つ */
    __opened: (name: string, act: () => unknown) => Promise<App>;
    __closed: (app: App) => Promise<void>;
    /** ダイアログを確定し、それで出たメッセージを返す */
    __submit: (dialog: App) => Promise<Message>;
    /** 描画されたカードの中の要素 */
    __cardElement: (id: string | null | undefined, selector: string) => Promise<HTMLElement>;
    /** `use()` などが返すメッセージを、型の付いたカードとして受け取る */
    __posted: <K extends keyof CardSystems>(
      message: Promise<ChatMessage | null | undefined>,
      type: K,
    ) => Promise<CardOf<K>>;
    __rollAttack: <K extends AttackKind>(id: string, type: K) => Promise<CardOf<K>>;
    __rollDamage: <K extends AttackKind>(id: string, type: K) => Promise<CardOf<K>>;
    /** アクターのトークンだけをターゲットにし、そのトークンを返す */
    __target: <A extends SavedActor>(actor: A) => Promise<TokenOf<A>>;
    /** 誰で振るかを決める。戻り値を呼ぶと元の担当に戻る */
    __actAs: (actor: SavedActor | null) => Promise<() => Promise<void>>;
    /** `act` で開いた要求ダイアログを埋めて、出た要求カードを返す */
    __requestResonance: (
      act: () => unknown,
      values: Record<string, string | boolean>,
    ) => Promise<{ message: Message; card: HTMLElement }>;
    /** 共鳴の要求カードから振り、結果カードを返す */
    __rollResonance: (card: HTMLElement) => Promise<Message>;
    /** 効果を乗せているあいだだけ `body` を走らせる */
    __withEffect: <T>(
      actor: SavedActor,
      data: { name: string } & Record<string, unknown>,
      body: (effect: SavedEffect) => T | Promise<T>,
    ) => Promise<T>;
    /** 同じく、効果のシートも開いておく。`ready` の要素が描かれてから `body` に入る */
    __withEffectSheet: <T>(
      actor: SavedActor,
      data: { name: string } & Record<string, unknown>,
      ready: string,
      body: (element: HTMLElement) => T | Promise<T>,
    ) => Promise<T>;
    __input: (root: ParentNode, name: string) => HTMLInputElement;
    __findUnresolvedKeys: (root: ParentNode) => string[];
    /** 閲覧・編集の両モードを描かせて、未解決の翻訳キーを拾う。編集モードで終わる */
    __leakedKeys: (sheet: ModeSheet) => Promise<string[]>;
    /** 効果タブを開き、編集モードに出る区分と、閲覧モードに残った空の区分の数を返す */
    __effectSections: (
      sheet: ModeSheet,
    ) => Promise<{ sections: (string | undefined)[]; emptyInPlay: number }>;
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
 * 操作をまとめた道具（`__openSheet` から `__withEffectSheet` まで）は、途中のどこで
 * 止まっても**ラベル付きで投げる**。ここで黙って先へ進むと、使っている検証が同時に
 * 「okと出るが何も確かめていない」状態になる。起きなかったことを自分の言葉で報告したい
 * 検証は、道具を使わず `__waitFor` を `soft: true` で呼ぶ。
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

    /**
     * 通知で説明のつかないエラーだけを返す。これが空でないなら本当に何かが壊れている。
     *
     * 中身の無い通知は何も説明しない。空文字はどのエラーにも含まれるので、除いておかないと
     * 空白だけの通知が1件出ただけで全部のエラーが説明のつくものになる
     */
    window.__unexpectedErrors = () => {
      const explained = window.__notes.map((n) => n.message.trim()).filter((text) => text !== "");
      return window.__errs.filter((e) => !explained.some((text) => e.includes(text)));
    };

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

    window.__gmIds = () => game.users.contents.filter((u) => u.isGM).map((u) => u.id!);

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

    window.__user = () => game.user!;

    window.__roll = (message) => {
      const roll = message?.rolls[0];
      if (roll?.constructor.name !== "EmokloreRoll") throw new Error("判定のロールが無い");
      return roll as EmokloreRoll;
    };

    // 本体の型では Scene と Canvas に tokens が出てこない
    window.__tokenOf = <A extends SavedActor>(actor: A) => {
      const scene = game.scenes.active as
        | (foundry.documents.Scene & { tokens: { contents: TokenOf<A>[] } })
        | null;
      return scene?.tokens.contents.find((t) => t.actor?.id === actor.id);
    };

    window.__controlled = () => canvas.tokens?.controlled ?? [];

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

    window.__openSheet = async (sheet, mode) => {
      if (!sheet.rendered) await sheet.render(true);
      await window.__waitFor(() => sheet.rendered && sheet.element, { label: "シートの描画" });
      if (mode) await window.__setMode(sheet, mode);
      return sheet;
    };

    /**
     * **`act` の前から開いていたものは数えない。** 前の検証が閉じ損ねたダイアログを掴むと、
     * 別の画面を操作したまま先へ進む。閉じかけのものも element が消えていくので除く
     */
    window.__opened = async (name, act) => {
      const known = new Set(foundry.applications.instances.values());
      await act();
      return window.__waitFor(
        () =>
          [...foundry.applications.instances.values()].find(
            (app) => app.constructor.name.includes(name) && app.rendered && !known.has(app),
          ),
        { label: `${name} が開く` },
      );
    };

    window.__closed = async (app) => {
      await window.__waitFor(() => ![...foundry.applications.instances.values()].includes(app), {
        label: `${app.constructor.name} が閉じる`,
      });
    };

    window.__submit = async (dialog) => {
      const before = game.messages.size;
      const button = dialog.element.querySelector<HTMLElement>("button[data-action=ok]");
      if (!button) throw new Error("ダイアログに確定ボタンが無い");
      button.click();
      await window.__waitFor(() => game.messages.size > before, { label: "確定後のメッセージ" });
      await window.__closed(dialog);
      return window.__messages().at(-1)!;
    };

    // メッセージのDOMは作成より遅れて届く
    window.__cardElement = (id, selector) =>
      window.__waitFor(
        () => document.querySelector<HTMLElement>(`[data-message-id="${id}"] ${selector}`),
        { label: `カードの描画 ${selector}` },
      );

    window.__posted = async (posting, type) => {
      const message = await posting;
      if (!message?.id) throw new Error(`${type} のカードが作られなかった`);
      await window.__waitFor(() => game.messages.get(message.id!), { label: `${type} のカード` });
      return window.__card(message.id, type);
    };

    // update のたびにモデルは作り直されるので、押したあとはメッセージから取り直して返す
    window.__rollAttack = async (id, type) => {
      await window.__cardAction(window.__card(id, type), "rollAttack");
      await window.__waitFor(() => window.__card(id, type).system.successCount !== null, {
        label: "攻撃判定の成功数",
      });
      return window.__card(id, type);
    };

    window.__rollDamage = async (id, type) => {
      await window.__cardAction(window.__card(id, type), "rollDamage");
      await window.__waitFor(() => window.__card(id, type).system.damageTotal !== null, {
        label: "ダメージの反映",
      });
      return window.__card(id, type);
    };

    window.__target = async (actor) => {
      const token = window.__tokenOf(actor);
      if (!token) throw new Error(`トークンがシーンに無い: ${actor.name}`);
      token.object.setTarget(true, { releaseOthers: true });
      await window.__waitFor(
        () => {
          const { targets } = window.__user();
          return targets.size === 1 && targets.has(token.object);
        },
        { label: "ターゲットの設定" },
      );
      return token;
    };

    // 選択中のトークンが担当より先に当たるので、選択も解く。担当の割り当てで本体が
    // トークンを掴み直すため、解くのは決めたあとになる
    window.__actAs = async (actor) => {
      const previous = window.__user().character;
      await window.__user().update({ character: actor?.id ?? null });
      for (const token of [...window.__controlled()]) token.release();
      await window.__waitFor(() => window.__controlled().length === 0, {
        label: "トークンの選択解除",
      });
      return async () => {
        await window.__user().update({ character: previous?.id ?? null });
      };
    };

    window.__requestResonance = async (act, values) => {
      const dialog = await window.__opened("Dialog", act);
      for (const [name, value] of Object.entries(values)) {
        const input = window.__input(dialog.element, name);
        if (typeof value === "boolean") input.checked = value;
        else input.value = value;
      }
      const message = await window.__submit(dialog);
      return { message, card: await window.__cardElement(message.id, ".em-resonance-request") };
    };

    window.__rollResonance = async (card) => {
      const before = game.messages.size;
      const button = card.querySelector<HTMLElement>("[data-action=rollResonance]");
      if (!button) throw new Error("要求カードに振るボタンが無い");
      button.click();
      // 判定のロールと結果カードの2件が出る
      await window.__waitFor(() => game.messages.size >= before + 2, { label: "判定と結果" });
      return window.__messages().at(-1)!;
    };

    window.__withEffect = async (actor, data, body) => {
      const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [data]);
      if (!effect) throw new Error(`効果を作れない: ${data.name}`);
      try {
        return await body(effect);
      } finally {
        await effect.delete();
      }
    };

    window.__withEffectSheet = (actor, data, ready, body) =>
      window.__withEffect(actor, data, async ({ sheet }) => {
        try {
          await sheet.render(true);
          await window.__waitFor(() => sheet.element?.querySelector(ready), {
            label: `効果シートの描画 ${ready}`,
          });
          return await body(sheet.element);
        } finally {
          await sheet.close();
        }
      });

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

    window.__leakedKeys = async (sheet) => {
      const leaked = new Set<string>();
      for (const mode of ["play", "edit"] as const) {
        await window.__setMode(sheet, mode);
        for (const key of window.__findUnresolvedKeys(sheet.element)) leaked.add(key);
      }
      return [...leaked];
    };

    // 区分の帯は、編集モードでは3つとも出す（作成の ＋ を置く場所）。閲覧モードでは
    // 中身のある区分だけを出すので、空の帯が残っていないことを見る
    window.__effectSections = async (sheet) => {
      const sections = () => [
        ...sheet.element.querySelectorAll<HTMLElement>("section.tab.effects [data-effect-type]"),
      ];
      await window.__setMode(sheet, "edit");
      sheet.changeTab("effects", "primary");
      const inEdit = sections().map((el) => el.dataset.effectType);
      await window.__setMode(sheet, "play");
      sheet.changeTab("effects", "primary");
      const empty = sections().filter((el) => !el.querySelector(".em-data-table__row"));
      return { sections: inEdit, emptyInPlay: empty.length };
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
