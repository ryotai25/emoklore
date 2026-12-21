import { isSkillKey, skills as skillDefinitions } from "../config/skills";
import { SKILL_LEVEL_MAX, SKILL_LEVEL_MIN } from "../rules/limits";
import { typedEntries } from "./object";

/**
 * キャラクター保管所（emoklore.charasheet.jp）が出力するJSONの形。
 * CCFOLIA形式でコピーしたものを想定している
 *
 * ユーザーが貼り付けた文字列が元なので、**どの項目も実際には無いことがある**。
 * 値の中身も `unknown` にしてあり、数として使う前に `toInteger` を通す。
 */
export interface CharSheetJSON {
  kind: "character";
  data: {
    name?: string | null;
    params?: Array<{ label: string; value?: unknown }> | null;
    status?: Array<{ label: string; value?: unknown; max?: unknown }> | null;
    memo?: string | null;
    externalUrl?: string | null;
    commands?: string | null;
  };
}

/**
 * 表示名 → キー の逆引き索引。
 *
 * `CONFIG.EMOKLORE` のラベルは `i18nInit` の `performPreLocalization` で翻訳済みの
 * 日本語文字列になっているので、そこから引き直せばベタ書きの対応表は要らない。
 * 技能を足したときに取り込み側の更新を忘れる、という事故を構造的に防ぐ。
 */
export function buildLabelIndex(config: Record<string, { label: string }>): Record<string, string> {
  return Object.fromEntries(Object.entries(config).map(([key, { label }]) => [label, key]));
}

/**
 * 索引を引く。ラベルは貼り付けられた文字列なので、`"constructor"` のような
 * プロトタイプのキーを拾わないよう自身のキーだけを見る
 */
const lookup = (index: Record<string, string>, label: string): string | undefined =>
  Object.hasOwn(index, label) ? index[label] : undefined;

/** 数または数字の文字列を数にする。数として読めなければ null */
const toInteger = (value: unknown): number | null => {
  const parsed = typeof value === "string" ? Number.parseInt(value, 10) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
};

/** 取り込みに使う逆引き索引一式 */
export type ImportIndexes = {
  characteristics: Record<string, string>;
  skills: Record<string, string>;
  baseSkills: Record<string, string>;
  emotions: Record<string, string>;
};

/**
 * `CONFIG.EMOKLORE` から索引を作る。
 *
 * ここだけが CONFIG に触れる。以下の解析関数は索引を引数で受け取るので、
 * Foundryを起動せずに単体テストできる。
 */
export function buildImportIndexes(): ImportIndexes {
  return {
    characteristics: buildLabelIndex(CONFIG.EMOKLORE.characteristics),
    skills: buildLabelIndex(CONFIG.EMOKLORE.skills),
    baseSkills: buildLabelIndex(CONFIG.EMOKLORE.baseSkills),
    emotions: buildLabelIndex(CONFIG.EMOKLORE.resonantEmotions),
  };
}

type ParsedEmotions = {
  emotions: { surface?: string; hidden?: string; root?: string };
  /** 索引に無く、取り込めなかったラベル */
  unrecognized: string[];
};

const EMOTION_PATTERNS = {
  // 例: 共鳴感情・表: 怒り(情念)
  surface: /共鳴感情[・·]表[:：]\s*([^(（\n]+)/,
  hidden: /共鳴感情[・·]裏[:：]\s*([^(（\n]+)/,
  root: /共鳴感情[・·]ルーツ[:：]\s*([^(（\n]+)/,
} as const;

/**
 * 例: ふりがな:てすと　てすと。共鳴感情と同じくメモ欄に入っている。
 *
 * 値の前の空白を飛ばすのに `\s*` を使わない。**改行まで飛び越えてしまう**ので、
 * 「ふりがな:」が空のときに次の行（`共鳴感情・表: …`）を読みとして取り込む。
 * 取り込み元のメモはまさにその並びになっている。
 */
const KANA_PATTERN = /ふりがな[:：][^\S\n]*(\S[^\n]*)/;

/**
 * memo欄からふりがなを取り出す。
 *
 * 感情と違って索引に照らす必要がない（自由記述で、そのまま表示するだけ）ので、
 * 見つかった行をそのまま返す。無ければ空文字。
 */
export function parseKana(memo: string): string {
  return memo.match(KANA_PATTERN)?.[1]?.trim() ?? "";
}

/**
 * memo欄から共鳴感情を取り出す。
 *
 * 正規のシートからのコピーであれば索引に無いラベルは来ないため、
 * 一致しないものは異常入力とみなして取り込まず、呼び出し側で警告する。
 * 生の文字列を保存すると、シートが未解決のi18nキーを表示してしまう。
 */
export function parseEmotions(memo: string, index: Record<string, string>): ParsedEmotions {
  const emotions: ParsedEmotions["emotions"] = {};
  const unrecognized: string[] = [];

  for (const [key, pattern] of typedEntries(EMOTION_PATTERNS)) {
    const label = memo.match(pattern)?.[1]?.trim();
    if (!label) continue;

    const emotionKey = lookup(index, label);
    if (emotionKey) {
      emotions[key] = emotionKey;
    } else {
      unrecognized.push(label);
    }
  }

  return { emotions, unrecognized };
}

/**
 * 技能名から特化名を切り出す。
 *
 * 保管所の出力は〈専門知識（デザイン）〉のように括弧で括る。シート側の表示は
 * 〈専門知識：考古学〉とコロン区切りなので、どちらの表記でも拾えるようにしている。
 * 全角・半角も両方受ける。
 */
const SPECIALIZATION_PATTERN = /^(.+?)\s*(?:[（(]\s*(.*?)\s*[）)]|[：:]\s*(.*))$/;

export type ParsedSkills = {
  /** 技能キー → レベル */
  skills: Record<string, number>;
  /** 技能キー → 特化名。特化を持つ技能だけ入る */
  specializations: Record<string, string>;
  /** 基本技能キー → レベル（常に1） */
  baseSkills: Record<string, number>;
  /** 索引に無く、取り込めなかった技能名 */
  unrecognized: string[];
};

/**
 * commands 欄のチャットパレットから技能を読み取る。
 *
 * 「2DM<=4 〈検索〉」「1DM<=3 〈＊調査〉」「3DM<=8 〈専門知識：考古学〉」の形。
 * ＊は基本技能、★はエクストラ技能の目印で、どちらも技能名からは外して引く。
 *
 * ダイス数がそのまま技能レベルになる。判定式が「ダイス数 = 技能レベル + ボーナス」
 * なので、ボーナスの無いチャットパレットではダイス数と技能レベルが一致する
 * （保管所の実データで確認済み。証拠: #14）。
 */
export function parseSkills(
  commands: string,
  index: Pick<ImportIndexes, "skills" | "baseSkills">,
): ParsedSkills {
  const skills: Record<string, number> = {};
  const specializations: Record<string, string> = {};
  const baseSkills: Record<string, number> = {};
  const unrecognized: string[] = [];

  for (const line of commands.split("\n")) {
    const match = line.match(/(\d+)DM<=\d+\s*[〈<]([＊★]?)([^〉>]+)[〉>]/);
    if (!match?.[1] || !match[3]) continue;

    const diceCount = Number.parseInt(match[1], 10);
    const marker = match[2];
    const [name, specialization] = splitSpecialization(match[3].trim());

    if (marker === "＊") {
      const key = lookup(index.baseSkills, name);
      if (key) {
        baseSkills[key] = 1; // 基本技能のレベルは常に1
      } else {
        unrecognized.push(`＊${name}`);
      }
      continue;
    }

    const key = lookup(index.skills, name);
    if (!key) {
      unrecognized.push(name);
      continue;
    }

    skills[key] = Math.max(SKILL_LEVEL_MIN, Math.min(SKILL_LEVEL_MAX, diceCount));
    if (specialization) specializations[key] = specialization;
  }

  return { skills, specializations, baseSkills, unrecognized };
}

/** 〈専門知識（デザイン）〉のような表記を技能名と特化名に分ける */
function splitSpecialization(raw: string): [name: string, specialization?: string | undefined] {
  const match = raw.match(SPECIALIZATION_PATTERN);
  if (!match?.[1]) return [raw];

  // 括弧とコロンのどちらで書かれていても、中身は同じ位置に入る
  return [match[1], (match[2] ?? match[3])?.trim() || undefined];
}

/** 保管所の status のうち、最大値まで取り込むもの */
const RESONANCE_LABEL = "共鳴";

/** 取り込む status のラベル。これ以外は読み飛ばす */
const STATUS_LABELS: readonly string[] = ["HP", "MP", RESONANCE_LABEL];

/**
 * 取り込みの中身。**適用はしない。**
 *
 * `Actor#update` に渡す形まで組み立てて返し、書き込みと通知は
 * `EmokloreActor#importFromCharSheet` が行う。読み取りと書き込みを分けてあるので、
 * この層は `documents/` を知らずに済む。
 */
export type CharSheetImport = {
  /** `Actor#update` にそのまま渡せる更新データ */
  updateData: Record<string, unknown>;
  /** 取り込み元の名前。空なら名前を変えない */
  name: string;
  /** 索引に無くて取り込めなかったもの。黙って捨てず知らせるために返す */
  unrecognizedEmotions: string[];
  unrecognizedSkills: string[];
};

/**
 * 保管所のJSONを、アクターに書き込める形へ組み立てる。
 */
export function buildCharSheetImport(jsonData: CharSheetJSON): CharSheetImport {
  if (jsonData.kind !== "character") {
    throw new Error("Invalid JSON: kind must be 'character'");
  }

  const { data } = jsonData;
  const updateData: Record<string, unknown> = {};
  const index = buildImportIndexes();

  // 名前
  if (data.name) {
    updateData.name = data.name;
  }

  // 能力値
  for (const param of data.params ?? []) {
    const key = lookup(index.characteristics, param.label);
    const value = toInteger(param.value);
    if (key && value !== null) updateData[`system.characteristics.${key}.value`] = value;
  }

  // リソース（HP / MP / 共鳴）
  for (const status of data.status ?? []) {
    const value = toInteger(status.value);
    if (value === null) continue;

    // HP・MPの最大値は取り込まない。能力値から prepareDerivedData が出し直すので、
    // 書いても保存されない（スキーマ側が persisted: false）。取り込み元の最大値と
    // 食い違うなら、原因は能力値のほうにある
    if (status.label === "HP") {
      updateData["system.resources.hp.value"] = value;
    } else if (status.label === "MP") {
      updateData["system.resources.mp.value"] = value;
    } else if (status.label === RESONANCE_LABEL) {
      updateData["system.resources.resonance.value"] = value;
      const max = toInteger(status.max);
      if (max !== null) updateData["system.resources.resonance.max"] = max;
    }
  }

  // 共鳴感情はメモ欄から拾う
  const unrecognizedEmotions: string[] = [];
  if (data.memo) {
    const { emotions, unrecognized } = parseEmotions(data.memo, index.emotions);
    for (const [key, value] of Object.entries(emotions)) {
      updateData[`system.emotions.${key}`] = value;
    }
    unrecognizedEmotions.push(...unrecognized);

    // ふりがなも同じメモ欄にある
    const kana = parseKana(data.memo);
    if (kana) updateData["system.kana"] = kana;

    // メモ欄はそのまま経歴の備考に入れておく
    updateData["system.biography.note"] = data.memo;
  }

  // 技能はチャットパレットから拾う
  const unrecognizedSkills: string[] = [];
  if (data.commands) {
    const { skills, specializations, unrecognized } = parseSkills(data.commands, index);
    unrecognizedSkills.push(...unrecognized);

    for (const [key, level] of Object.entries(skills)) {
      updateData[`system.skills.${key}.level`] = level;
    }

    // 特化名はスキーマに specialization を持つ技能にだけ入れる
    for (const [key, specialization] of Object.entries(specializations)) {
      if (isSkillKey(key) && skillDefinitions[key].hasSpecialization) {
        updateData[`system.skills.${key}.specialization`] = specialization;
      }
    }
  }

  // 元ページのURLはフラグに残しておく
  if (data.externalUrl) {
    updateData["flags.emoklore.externalUrl"] = data.externalUrl;
  }

  return {
    updateData,
    name: data.name ?? "",
    unrecognizedEmotions,
    unrecognizedSkills,
  };
}

/**
 * 検証の結果。
 *
 * 判別可能unionにしてあるので、`valid` を見れば `data` と `error` の
 * どちらがあるかが型で決まる。`{ valid: boolean; data?: T; error?: string }`
 * だと、valid を確かめたあとでも data が任意のままで、呼び出し側が
 * `data!` と書くしかなくなる。
 */
export type CharSheetValidation =
  { valid: true; data: CharSheetJSON } | { valid: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 無いか、文字列か */
const isOptionalText = (value: unknown): value is string | null | undefined =>
  value === undefined || value === null || typeof value === "string";

/** 無いか、`label` を持つ要素の配列か */
const isOptionalEntries = (value: unknown): value is Array<{ label: string }> | null | undefined =>
  value === undefined ||
  value === null ||
  (Array.isArray(value) &&
    value.every((entry) => isRecord(entry) && typeof entry.label === "string"));

const isCharSheetData = (data: Record<string, unknown>): data is CharSheetJSON["data"] =>
  [data.name, data.memo, data.commands, data.externalUrl].every(isOptionalText) &&
  [data.params, data.status].every(isOptionalEntries);

/**
 * 取り込む数値がすべて数として読めるか。
 *
 * 見るのは**取り込む項目だけ**。共鳴の「強度」のように取り込まない項目には、
 * 数の入っていないものがありうる。
 */
const hasReadableNumbers = (
  { params, status }: CharSheetJSON["data"],
  characteristics: Record<string, string>,
): boolean =>
  (params ?? [])
    .filter(({ label }) => lookup(characteristics, label))
    .every(({ value }) => toInteger(value) !== null) &&
  (status ?? [])
    .filter(({ label }) => STATUS_LABELS.includes(label))
    .every(({ value }) => toInteger(value) !== null);

/**
 * 貼り付けられた文字列が保管所のJSONとして妥当かを調べる。
 *
 * ここを通ったものは、そのまま `buildCharSheetImport` に渡してよい。
 *
 * @param characteristics 能力値の逆引き索引。単体テストだけが渡す
 */
export function validateCharSheetJSON(
  jsonString: string,
  characteristics?: Record<string, string>,
): CharSheetValidation {
  let json: unknown;
  try {
    json = JSON.parse(jsonString);
  } catch (_error) {
    return { valid: false, error: "EMOKLORE.Import.ErrorInvalidJSON" };
  }

  if (!isRecord(json) || json.kind !== "character") {
    return { valid: false, error: "EMOKLORE.Import.ErrorInvalidKind" };
  }

  const { kind, data } = json;
  if (!isRecord(data)) {
    return { valid: false, error: "EMOKLORE.Import.ErrorMissingData" };
  }

  if (!isCharSheetData(data)) {
    return { valid: false, error: "EMOKLORE.Import.ErrorInvalidFormat" };
  }

  if (!hasReadableNumbers(data, characteristics ?? buildImportIndexes().characteristics)) {
    return { valid: false, error: "EMOKLORE.Import.ErrorInvalidNumber" };
  }

  return { valid: true, data: { kind, data } };
}
