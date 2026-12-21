import type { ApplicationRenderContext, ApplicationTab } from "@client/applications/_types.mjs";
import type { HandlebarsRenderOptions } from "@client/applications/api/handlebars-application.mjs";
import type { SchemaField } from "@common/data/fields.mjs";
import type { CharacterDataModel } from "../data/character";
import type {
  ArmorDataModel,
  HowlingDataModel,
  SkillDataModel,
  WeaponDataModel,
} from "../data/item-models";
import type { KaiDataModel } from "../data/kai";
import type { NpcDataModel } from "../data/npc";
import type { EmokloreActor } from "../documents/actor";
import type { EmokloreItem } from "../documents/item";
import type { ModifierDirection } from "../utils/effect-breakdown";
import type { HowlingRow } from "../utils/howling";
import type { SkillDisplay } from "../utils/skill";
import type { ValueSegment } from "./helpers";

/**
 * `HandlebarsApplicationMixin` の返り値に足りない静的メンバー。
 *
 * 本体のJSDocは `@param {Constructor<ApplicationV2>}` とインスタンス側しか宣言していないので
 * （`client/applications/api/handlebars-application.mjs:32`）、mixinを通すと `ApplicationV2` の
 * 静的メンバーが型から落ち、`DEFAULT_OPTIONS` / `TABS` を `override` で名乗れなくなる（TS4113）。
 * 実際に override しているものだけ交差型で足す。本体が静的側を持つようになったら消せる。
 */
export type ApplicationV2Statics = Pick<
  typeof foundry.applications.api.ApplicationV2,
  "DEFAULT_OPTIONS" | "TABS"
>;

export type EmotionKey = "surface" | "hidden" | "root";

/** 共鳴感情の表示用データ。どちらも翻訳済みの文字列で、未選択なら空文字 */
export type EmotionRow = { label: string; attribute: string };

// renderに独自オプション（mode等）を載せて受け渡すための型
export type EmokloreRenderOptions = HandlebarsRenderOptions & {
  mode?: number;
  renderContext?: string;
};

/**
 * 技能1行の、効果による修正の表示データ。
 *
 * `context/skill-mods.ts` が判定と同じ道（`resolveSkillRoll`）から組む。
 * 閲覧モードの行だけが使い、編集モードは基準値のまま出す。
 */
export type SkillRowMod = {
  /** 効果で判定が動いているか。ツールチップの有無 */
  modified: boolean;
  /**
   * 判定値セルの色。この技能ひとつを狙った効果で判定値か成功数が動いていれば向きが入る。
   * 系統・能力値・全体に掛かる効果だけなら null（値は動くが色は付けない）
   */
  targetDirection: ModifierDirection | null;
  /** Lvセルの色。この技能ひとつを狙った効果でダイスボーナスが動いていれば向きが入る */
  levelDirection: ModifierDirection | null;
  /** セルに出す実効判定値（基準値＋判定値修正の合算） */
  target: number;
  baseTarget: number;
  /** ダイスボーナスが効いているか */
  bonusApplies: boolean;
  diceCount: number;
  successMod: number;
  /** `data-tooltip-html` に入れる内訳。修正が無ければ空文字 */
  tooltipHTML: string;
};

/**
 * 系統・能力値など、行をまたぐ適用先に掛かっている効果の表示。
 * 見出しやアイコンに色を付け、内訳はその要素のツールチップが持つ
 */
export type ScopeMod = {
  direction: ModifierDirection;
  /** `data-tooltip-html` に入れる内訳 */
  tooltipHTML: string;
};

/**
 * 閲覧モードの技能1行。修得技能・基本技能・カスタム技能を同じ形に均したもの。
 *
 * 行の形を1種類にしてあるのは、系統の枠の中で3種を同じ列に並べるため。判定の引き方
 * （キーかアイテムidか）だけが種別で変わるので、テンプレートには属性の値として渡す
 */
export type SkillPlayRow = {
  /** シートの `data-roll-type`。判定のハンドラがこれで引き方を決める */
  rollType: "skill" | "base-skill" | "custom-skill";
  /** 組込技能・基本技能のキー。カスタム技能は空文字 */
  skillKey: string;
  /** カスタム技能のアイテムid。組込・基本は空文字 */
  itemId: string;
  /** 区分の印（`＊` / `★`）。印の列に置く */
  mark: string;
  /** 分野まで込みで、印を含まない表示名 */
  name: string;
  /** 修得レベル。基本技能はレベルを持たないので null */
  level: number | null;
  /** Lvの段。修得レベルぶんだけ true。基本技能は空 */
  pips: boolean[];
  rollMod: SkillRowMod;
  characteristicIcon: string;
  /** 参照能力値に掛かっている効果。アイコンの色とツールチップ */
  characteristicMod: ScopeMod | null;
};

/** 閲覧モードの系統ひとつぶん。修得技能が先、基本技能が後 */
export type SkillGroupSection = {
  /** 技能グループのキー。どれにも属さない技能の枠は空文字 */
  key: string;
  label: string;
  /** 系統に掛かっている効果。見出しの色とツールチップ */
  mod: ScopeMod | null;
  rows: SkillPlayRow[];
};

/** 編集モードの系統ひとつぶん。組込技能が先、カスタム技能が後 */
export type SkillEditGroup = {
  /** 技能グループのキー。どれにも属さないカスタム技能の区切りは空文字 */
  key: string;
  label: string;
  /** 組込技能。行の partial がキーを別に受け取るので、対で持つ */
  skills: Array<{ key: string; row: SkillRow }>;
  customSkills: CustomSkillRow[];
};

/**
 * 技能1行の表示用データ。保存値と、技能の見せ方（`describeSkill`）を合流させたもの。
 *
 * 名前まわり（label / marker / 能力値のラベルとアイコン）は `SkillDisplay` が持つ。
 * ここに書き足すのは、その技能のアクター側の値と、入力に要るものだけ。
 */
export type SkillRow = SkillDisplay & {
  /**
   * スキーマのフィールド。編集モードで formInput に渡す。
   *
   * `schema.getField()` は見つからなければ undefined を返す。スキーマは
   * CONFIG.EMOKLORE と同じキー集合から作るので実際には引けるが、型のうえでは
   * 落ちうるものとして扱う（テンプレート側は未定義なら描画しないだけで済む）。
   */
  field: foundry.data.fields.DataField | undefined;
  level: number;
  target: number;
  specialization?: string | undefined;
  isExtra: boolean;
  /** 編集モードの段入力に渡す。フォームの名前と段の並び */
  name: string;
  levelSegments: ValueSegment[];
  rollMod: SkillRowMod;
};

/**
 * label を持つスキーマフィールド。
 *
 * 本体の DataField は label を options から動的に載せており、クラスのプロパティ
 * として宣言していない（common/data/fields.mjs の `_defaults`）。そのため型には
 * 出てこないので、実際に使うメンバーだけを交差型で補う。
 */
export type LabeledField = foundry.data.fields.DataField & { label?: string };

/** 経歴の項目の定義。並び順と見せ方だけを持ち、値は持たない */
export type BiographyFieldDef = {
  key: string;
  /** ラベルと値を横に並べる */
  inline?: boolean;
  /** 値をHTMLとして流し込む */
  html?: boolean;
};

/** 経歴1項目の表示用データ */
export type BiographyRow = {
  key: string;
  label: string;
  /** 保存値そのまま。編集モードの formGroup に渡す */
  value: string;
  /** 閲覧モードで出す文字列。備考は enrichHTML を通した結果が入る */
  display: string;
  field: unknown;
  inline: boolean;
  html: boolean;
};

/**
 * カスタム技能1行の表示用データ。
 *
 * 組込技能（SkillRow）と違ってスキーマのフィールドを渡さない。編集の出し分けは
 * 「フィールドがあるか」ではなく「選べる能力値が2件以上か」で決まるため。
 */
export type CustomSkillRow = SkillDisplay & {
  /** 元になる skill アイテムのid。編集・削除・判定はこれで引く */
  id: string;
  /** 技能グループのキー。どれにも属さなければ空文字。閲覧モードの枠の振り分けに使う */
  group: string;
  level: number;
  target: number;
  isBase: boolean;
  /** 技能ポイントを倍で数えるかの判断に使う。表示側は marker を見る */
  isExtra: boolean;
  /** 2件以上あれば選択欄を出す。1件なら表示名だけ */
  characteristicOptions: Array<{ value: string; label: string; selected: boolean }>;
  hasCharacteristicChoice: boolean;
  /**
   * 段入力のラジオをまとめる name。保存しないミラーのパスを指す。
   *
   * 実際の書き込みは selectSegment がアイテムへ回す。フォームに載っても
   * `persisted: false` の枠なので本体が捨てる（保存データには出ない）
   */
  name: string;
  levelSegments: ValueSegment[];
  rollMod: SkillRowMod;
};

/** 基本技能の表示用データ。判定のトリガとして1行1ボタンで並べる */
export type BaseSkillRow = SkillDisplay & {
  key: string;
  /** 技能グループのキー。閲覧モードの枠の振り分けに使う */
  group: string;
  target: number;
  rollMod: SkillRowMod;
};

/** 技能タブのコンテキスト。共鳴者とNPCで共有する（`context/skills.ts` が組む） */
export type SkillsContext = {
  /** 基本技能の全件。NPCの表示選択リストが使う */
  baseSkills: BaseSkillRow[];
  /** 編集モードの系統ごとの区切り。行を持たない系統は含まない */
  skillEditGroups: SkillEditGroup[];
  /** 閲覧モードの系統ごとの枠。行を持たない系統は含まない */
  skillGroups: SkillGroupSection[];
  /** 技能ポイントの残り。超えていれば負 */
  skillPointRemaining: number;
  skillPointMax: number;
};

/**
 * 武器1行の表示用データ。アイテムタブは読むだけの一覧なので、値はすべて表示用の文字列。
 *
 * 間合いとダメージ式は WeaponDataModel の派生値を翻訳・整形したもの。
 */
export type WeaponRow = {
  id: string;
  name: string;
  img: string;
  /** 射程。近接武器と未記入の遠隔武器は間合いの表示名になる */
  rangeLabel: string;
  /** 「【成功数】D3 ＋ 1D3」形式のダメージ式 */
  damagePreview: string;
  equipped: boolean;
};

/** 防具1行の表示用データ。武器と同じく読むだけの一覧で、装備トグルだけが書ける */
export type ArmorRow = {
  id: string;
  name: string;
  img: string;
  defense: number;
  coverage: string;
  equipped: boolean;
};

export type CharacteristicsMap = Record<
  string,
  {
    /** スキーマのフィールド。引けない場合があるのは SkillRow#field と同じ */
    field: foundry.data.fields.DataField | undefined;
    value: number;
    /** 能力値のFont Awesomeアイコンクラス */
    icon: string;
    /** この能力値に掛かっている効果。アイコンの色とツールチップ */
    mod: ScopeMod | null;
    /** 編集モードの段入力に渡す。フォームの名前と段の並び */
    name: string;
    segments: ValueSegment[];
  }
>;

export type EmokloreActorSheetActions = {
  roll: (event: Event, target: HTMLElement) => Promise<unknown>;
  // 行の埋め込みドキュメント（アイテム・効果）の開く・作る・消す。どのアクターシートも
  // 同じ操作なので基底が持ち、マークアップに data-action がある種別だけで実際に発火する
  viewDoc: (event: Event, target: HTMLElement) => Promise<void>;
  createDoc: (event: Event, target: HTMLElement) => Promise<void>;
  deleteDoc: (event: Event, target: HTMLElement) => Promise<void>;
  // 効果・装備のトグル、技能の段入力と作成。行操作と同じく基底が持ち、
  // マークアップに data-action がある種別だけで実際に発火する
  toggleEffect: (event: Event, target: HTMLElement) => Promise<void>;
  toggleEquipped: (event: Event, target: HTMLElement) => Promise<void>;
  selectSegment: (event: Event, target: HTMLElement) => Promise<void>;
  createSkill: (event: Event, target: HTMLElement) => Promise<void>;
  // mixin側のDEFAULT_OPTIONSから継承チェーン経由でマージされるので、各シートでの宣言は任意
  toggleMode?: (event: Event, target: HTMLElement) => Promise<void>;
};

/**
 * 行の右クリックメニューの項目。
 *
 * 本体の ContextMenuEntry のうち実際に使うものだけ。**綴りは v14 のもの**で、
 * `name` / `condition` / `callback` は非推奨（`ux/context-menu.mjs`）。`label` は
 * 本体が `_loc` を通すのでキーをそのまま入れる。
 */
export interface RowContextEntry {
  label: string;
  icon: string;
  /** メニューを開くたびに評価される */
  visible?: () => boolean;
  onClick: (event: PointerEvent, target: HTMLElement) => void;
}

/**
 * 並び替えの対象になる ActiveEffect。
 *
 * `parent` / `sort` はスキーマとClientDocumentMixin由来で、本体JSDocの型に出てこない。
 * 使う分だけ交差型で足す（`utils/effects.ts` の SheetActiveEffect と同じ扱い）。
 */
export type SheetEffect = ActiveEffect & { parent: unknown; sort: number };

/**
 * ウィンドウ枠の操作メニュー（⋮）の項目。
 *
 * 本体の ApplicationHeaderControlsEntry のうち、実際に使うメンバーだけを並べている。
 * `ownership` は DocumentSheetV2._getHeaderControls が testUserPermission で絞るのに使う。
 */
export interface EmokloreHeaderControl {
  action: string;
  icon: string;
  label: string;
  ownership?: string;
}

// window / form は mixin 側の DEFAULT_OPTIONS が継承チェーン経由でマージされるため任意
export interface EmokloreActorSheetOptions {
  classes: string[];
  actions: EmokloreActorSheetActions;
  window?: {
    resizable?: boolean;
    controls?: EmokloreHeaderControl[];
  };
  form?: {
    submitOnChange: boolean;
  };
}

/**
 * シートが参照するドキュメントのメンバー。
 *
 * 本体の ClientDocumentMixin はJSDocがジェネリクスを消しているため、
 * これらが Document の型に出てこない。実際に使うものだけを交差型で補う。
 */
export type SheetDocument = foundry.abstract.Document & {
  isOwner: boolean;
  limited: boolean;
  documentName: string;
  system: { schema: { fields: Record<string, foundry.data.fields.DataField> } };
  flags: Record<string, unknown>;
};

export interface EmokloreDocumentSheetContext extends ApplicationRenderContext {
  isPlay: boolean;
  owner: boolean;
  limited: boolean;
  gm: boolean;
  // ドキュメント種別を問わない基底なので絞らない。
  // 各シートが自分のコンテキスト型（CharacterContext など）で具体化する
  document: unknown;
  system: unknown;
  systemFields: Record<string, foundry.data.fields.DataField>;
  flags: Record<string, unknown>;
}

// actions / window / form はサブクラス側で省略できる（mixinのDEFAULT_OPTIONSがマージされるため）
export interface EmokloreDocumentSheetOptions {
  classes: string[];
  actions?: Record<string, (event: Event, target: HTMLElement) => Promise<unknown>>;
  position?: {
    width?: number;
    height?: number;
  };
  window?: {
    resizable?: boolean;
    controls?: EmokloreHeaderControl[];
  };
  form?: {
    submitOnChange: boolean;
  };
}

/**
 * どのシートのコンテキストも共通で持つもの。
 *
 * **基底（`EmokloreDocumentSheetContext`）は継承しない。** あちらは
 * `ApplicationRenderContext` 由来の `[key: string]: unknown` を引き継ぐので、
 * `context.charPintSum = 1` のような打ち間違いが型チェックを素通りする（実測で確認済み）。
 * 交差型には index signature が入らないため、この形なら閉じたまま共有できる。
 */
export type SheetContextBase<D, S> = {
  isPlay: boolean;
  owner: boolean;
  limited: boolean;
  gm: boolean;
  document: D;
  system: S;
  systemFields: Record<string, foundry.data.fields.DataField>;
  flags: Record<string, unknown>;
};

/**
 * characterシートのコンテキスト。
 *
 * `_prepareContext` のキャストは閉じた型のままでも素の as 1つで通る
 * （アサーションの比較可能性は代入可能性より緩いため）。
 */
export type CharacterContext = SheetContextBase<EmokloreActor, CharacterDataModel> & {
  config: typeof CONFIG.EMOKLORE;
  // テンプレートが system.emotions も参照するので、紛れないよう emotionRows にしている
  emotionRows: Record<EmotionKey, EmotionRow>;
  /** 追加取得した共鳴感情。枚数が決まらないので配列 */
  acquiredEmotionRows: EmotionRow[];
  characteristics?: CharacteristicsMap;
  /** 能力値ポイントの残り。超えていれば負 */
  charPointRemaining?: number;
  charPointMax?: number;
  /** サイドバーを畳んでいるか。トグルの aria-expanded に使う */
  sidebarCollapsed?: boolean;
  baseSkills?: BaseSkillRow[];
  /** 編集モードの系統ごとの区切り */
  skillEditGroups?: SkillEditGroup[];
  /** 閲覧モードの系統ごとの枠 */
  skillGroups?: SkillGroupSection[];
  skillPointRemaining?: number;
  skillPointMax?: number;
  // 経歴は横並びの組（年齢・性別）と、それ以降を分けて渡す
  biographyPairedRows?: BiographyRow[];
  biographyRows?: BiographyRow[];
  tabs: Record<string, ApplicationTab>;
  tab?: unknown;
  weapons?: WeaponRow[];
  armors?: ArmorRow[];
  effects?: ReturnType<typeof import("../utils/effects").prepareActiveEffectCategories>;
  /** いま受けているハウリング反応。効果タブの専用区分に並ぶ */
  howlings?: HowlingRow[];
};

/**
 * カスタム技能シートのコンテキスト。
 *
 * 共通の8項目は SheetContextBase が持つ（理由はそちらを参照）。
 */
export type SkillContext = SheetContextBase<EmokloreItem, SkillDataModel> & {
  /** 区分の翻訳済み表示名。「ベース技能」「通常技能」「エクストラ技能」 */
  categoryLabel: string;
  /** 参照能力値。複数あるものは「身体／器用」 */
  characteristicLabel: string;
  /** 技能グループの翻訳済み表示名。所属しなければ「なし」 */
  groupLabel: string;
  /** レベルの行を出すか。ベース技能はレベルを持たないので出さない */
  showLevel: boolean;
  /** enrichHTML 済みの備考 */
  notesHTML: string;
};

/**
 * 防具シートのコンテキスト。
 *
 * 共通の8項目は SheetContextBase が持つ（理由はそちらを参照）。
 */
export type ArmorContext = SheetContextBase<EmokloreItem, ArmorDataModel> & {
  /** 適用条件の行を閲覧で出すか。未記入なら出さない */
  showCoverage: boolean;
  /** enrichHTML 済みの備考 */
  notesHTML: string;
};

/**
 * ハウリング反応シートのコンテキスト。
 *
 * 共通の8項目は SheetContextBase が持つ（理由はそちらを参照）。
 */
export type HowlingContext = SheetContextBase<EmokloreItem, HowlingDataModel> & {
  /** 分類の翻訳済み表示名。「反射」「同調」など */
  categoryLabel: string;
  /** 回復判定に使う技能の並び。「＊自我／心理」。指定が無ければ空文字 */
  recoverySkillLabel: string;
  /** enrichHTML 済みの効果 */
  effectHTML: string;
  /** enrichHTML 済みのフレーバー */
  notesHTML: string;
};

/**
 * 武器シートのコンテキスト。
 *
 * 共通の8項目は SheetContextBase が持つ（理由はそちらを参照）。
 */
export type WeaponContext = SheetContextBase<EmokloreItem, WeaponDataModel> & {
  /** 参照技能の翻訳済み表示名 */
  attackSkillLabel: string;
  /** 間合いの翻訳済み表示名。「近接」「遠隔」 */
  rangeTypeLabel: string;
  /** 射程の行を閲覧で出すか。近接武器と未記入の遠隔武器では間合いと重複するので出さない */
  showRange: boolean;
  /** 「【成功数】D3 ＋ 1D3」形式のダメージ式 */
  damagePreview: string;
  /** enrichHTML 済みの備考 */
  notesHTML: string;
};

/** 人間NPCシートの能力値1行。共鳴者のカード（段入力）と違い、素の数値入力で編集する */
export type NpcCharacteristicRow = {
  key: string;
  label: string;
  icon: string;
  /** この能力値に掛かっている効果。アイコンの色とツールチップ */
  mod: ScopeMod | null;
  value: number;
  /** 入力のスキーマフィールド。min / max はここから来る（SkillRow#field と同じ扱い） */
  field: foundry.data.fields.DataField | undefined;
};

/**
 * 人間NPCシートのコンテキスト。
 *
 * 共通の8項目は SheetContextBase が持つ（理由はそちらを参照）。技能タブの行は
 * 共鳴者と同じ型（`SkillsContext` の分配）で、パートごとに積むので optional。
 */
export type NpcSheetContext = SheetContextBase<EmokloreActor, NpcDataModel> & {
  tabs: Record<string, ApplicationTab>;
  tab?: unknown;
  characteristics?: NpcCharacteristicRow[];
  /** 編集モードの系統ごとの区切り */
  skillEditGroups?: SkillEditGroup[];
  /** 閲覧モードの系統ごとの枠。基本技能は `shownBaseSkills` に選ばれたものだけが入る */
  skillGroups?: SkillGroupSection[];
  /** 編集モードの「プレイ画面に出す」選択リスト。選択によらず全件 */
  baseSkillToggles?: Array<BaseSkillRow & { shown: boolean }>;
  weapons?: WeaponRow[];
  armors?: ArmorRow[];
  effects?: ReturnType<typeof import("../utils/effects").prepareActiveEffectCategories>;
};

/**
 * 怪異シートのコンテキスト。
 *
 * 共通の8項目は SheetContextBase が持つ（理由はそちらを参照）。
 * パートごとに積むフィールドは optional。
 */
export type KaiSheetContext = SheetContextBase<EmokloreActor, KaiDataModel> & {
  tabs: Record<string, ApplicationTab>;
  tab?: unknown;
  /** 「感情（属性）」の並び。属性順に整えたもの */
  selectedEmotions?: Array<{ key: string; label: string }>;
  /** enrichHTML 済みの憑依変異 */
  mutationHTML?: string;
  /** 共鳴表への @UUID リンク。参照が無ければ空文字 */
  resonanceTableLink?: string;
  /**
   * 攻撃1件ぶんのフィールド。ラベルとプレースホルダを引くために積む。
   *
   * `attacks` は ArrayField なので、要素のフィールドは
   * `systemFields.attacks.element.fields` に居る（本体は要素の `name` を
   * "element" に固定する）。テンプレートから毎回この道を辿ると読めないので、
   * コンテキスト側で解決しておく
   */
  attackFields?: SchemaField["fields"];
  /** 閲覧モードの攻撃の行。保存値の並びのまま、見せる形に整えたもの */
  attackRows?: KaiAttackRow[];
  effects?: ReturnType<typeof import("../utils/effects").prepareActiveEffectCategories>;
};

/**
 * 怪異の攻撃1行（閲覧）。名前・ダイス・判定値・ダメージ・消費MPの5列に載せる。
 *
 * 技能の行と同じ読み方にしてある — 技能は「Lv（＝振る数）」の右に判定値の枠、
 * 攻撃は「2DM」の右に判定値の枠。判定値だけが枠に入る
 */
export type KaiAttackRow = {
  /** 攻撃名。未記入なら代わりの表示名 */
  name: string;
  /** 振るダイス。「2DM」。判定を持たない攻撃は「判定なし（成功数3）」 */
  dice: string;
  /** 判定値。判定を持たない攻撃は null（枠ごと出さない） */
  target: number | null;
  /** 読める形にしたダメージ式。持たなければ空文字 */
  damage: string;
  /** 消費MP。0なら出さない */
  mpCost: number;
};
