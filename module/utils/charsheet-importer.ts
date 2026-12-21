import { SKILL_LEVEL_MAX, SKILL_LEVEL_MIN } from "../rules/limits";
import { typedEntries } from "./object";

/**
 * キャラクター保管所（emoklore.charasheet.jp）が出力するJSONの形。
 * CCFOLIA形式でコピーしたものを想定している
 *
 * ユーザーが貼り付けた文字列を JSON.parse しただけのものなので、**どの項目も
 * 実際には無いことがある**。必須として宣言すると、取り込み側が確かめないまま回し、
 * 壊れたJSONを貼ったときに例外になる。型の側で任意にしておけば、確かめないと通らない。
 */
export interface CharSheetJSON {
  kind: "character";
  data: {
    name?: string;
    params?: Array<{ label: string; value: string }>;
    status?: Array<{ label: string; value: number | string; max: number | string }>;
    initiative?: number;
    memo?: string;
    externalUrl?: string;
    commands?: string;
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

    const emotionKey = index[label];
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
      const key = index.baseSkills[name];
      if (key) {
        baseSkills[key] = 1; // 基本技能のレベルは常に1
      } else {
        unrecognized.push(`＊${name}`);
      }
      continue;
    }

    const key = index.skills[name];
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
  if (Array.isArray(data.params)) {
    for (const param of data.params) {
      const key = index.characteristics[param.label];
      if (key) {
        updateData[`system.characteristics.${key}.value`] = Number.parseInt(param.value, 10);
      }
    }
  }

  // リソース（HP / MP / 共鳴）
  if (data.status && Array.isArray(data.status)) {
    for (const status of data.status) {
      const label = status.label;
      const value =
        typeof status.value === "string" ? Number.parseInt(status.value, 10) : status.value;
      const max = typeof status.max === "string" ? Number.parseInt(status.max, 10) : status.max;

      // HP・MPの最大値は取り込まない。能力値から prepareDerivedData が出し直すので、
      // 書いても保存されない（スキーマ側が persisted: false）。取り込み元の最大値と
      // 食い違うなら、原因は能力値のほうにある
      if (label === "HP") {
        updateData["system.resources.hp.value"] = value;
      } else if (label === "MP") {
        updateData["system.resources.mp.value"] = value;
      } else if (label === "共鳴") {
        updateData["system.resources.resonance.value"] = value;
        updateData["system.resources.resonance.max"] = max;
      }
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
      const config = CONFIG.EMOKLORE.skills[key as keyof typeof CONFIG.EMOKLORE.skills];
      if (config?.hasSpecialization) {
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

/**
 * 貼り付けられた文字列が保管所のJSONとして妥当かを調べる
 */
export function validateCharSheetJSON(jsonString: string): CharSheetValidation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch (_error) {
    return { valid: false, error: "EMOKLORE.Import.ErrorInvalidJSON" };
  }

  if (typeof parsed !== "object" || parsed === null) {
    return { valid: false, error: "EMOKLORE.Import.ErrorInvalidKind" };
  }

  // ここまでで object であることしか分かっていない。中身の有無はこの下で見る
  const json = parsed as Partial<CharSheetJSON>;

  if (json.kind !== "character") {
    return { valid: false, error: "EMOKLORE.Import.ErrorInvalidKind" };
  }

  if (!json.data || typeof json.data !== "object") {
    return { valid: false, error: "EMOKLORE.Import.ErrorMissingData" };
  }

  return { valid: true, data: { kind: json.kind, data: json.data } };
}
