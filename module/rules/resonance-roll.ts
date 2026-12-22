import { meetsRequirement } from "./success";
import { formatDMPart, type ModifierSet, type RollSpec } from "./types";

/** 共鳴感情の一致度 */
export type ResonanceMatch = "none" | "root" | "completely";

export const isResonanceMatch = (value: string): value is ResonanceMatch =>
  value === "none" || value === "root" || value === "completely";

export type ResonanceRollParams = {
  /** 現在の共鳴値 */
  resonanceValue: number;
  /** 判定の強度（目標値になる） */
  intensity: number;
  emotionMatch?: ResonanceMatch | undefined;
  /**
   * 共鳴判定に効く修正。〈∞共鳴〉への効果（残響「ハーモニー」）と、
   * DLが与えるダイスボーナスを合算したもの
   */
  mod: ModifierSet;
};

/**
 * ハウリング（極限共鳴）が起きる成功数の下限。
 *
 * ルールブックは「トリプル（極限成功）以上」と書く。成功数で持つのは、結果名が
 * 4〜9をすべてミラクルに潰すため（成功数の比較は `rules/success.ts` と同じ考え方）。
 */
const HOWLING_SUCCESS = 3;

/**
 * 憑依判定で上がる〈∞共鳴〉の量。
 *
 * 共鳴判定と違い、上昇値の指定を受けず**成否によらず**1上がる。
 */
const POSSESSION_RISE = 1;

/**
 * 強度の入力値を有効な範囲に丸める。
 *
 * 未入力・数値でない・0以下はすべて1として扱う。
 */
export function normalizeIntensity(value: number): number {
  return Number.isNaN(value) || value <= 0 ? 1 : value;
}

/**
 * 共鳴判定の内容を決める。
 *
 * 共鳴値がそのままダイス数になり、ルーツ属性一致で+1、完全一致で2倍になる。
 *
 * **一致度を先に効かせてからダイスボーナスを足す。** 順序を入れ替えると完全一致の
 * ダイス数が変わってしまう（共鳴値3にボーナス1なら、正しくは3×2+1=7で、
 * 先に足すと(3+1)×2=8になる）。倍率はレベルに掛かるもので、ボーナスは判定に足す
 * ものなので、掛ける相手にボーナスを混ぜない。
 */
export function resolveResonanceRoll({
  resonanceValue,
  intensity,
  emotionMatch,
  mod,
}: ResonanceRollParams): RollSpec {
  let diceCount = resonanceValue;

  if (emotionMatch === "root") {
    diceCount += 1;
  } else if (emotionMatch === "completely") {
    diceCount *= 2;
  }

  return {
    diceCount: diceCount + mod.bonus,
    target: intensity + mod.target,
    successMod: mod.success,
    dmFormula: `${formatDMPart(diceCount, mod.bonus)}DM≦${formatDMPart(intensity, mod.target)}`,
  };
}

/**
 * 判定のあとに上がる〈∞共鳴〉を決める式。上がらなければ空文字。
 *
 * 数ではなく式で返すのは、ダイスを振るのが呼び出し側の仕事だから。式のまま渡せば、
 * 上がらないときにダイスを振らずに済む。
 *
 * @param rise DLが指定した上昇値。憑依判定では読まない
 */
export function resolveRiseFormula({
  possessionMode,
  successCount,
  rise,
}: {
  possessionMode: boolean;
  successCount: number;
  rise: string;
}): string {
  if (possessionMode) return `${POSSESSION_RISE}`;
  return successCount > 0 ? rise : "";
}

/** 上昇値の式を振った結果を0以上の整数に丸める。`1d3/2` のような式は端数を持つ */
export function normalizeRise(value: number): number {
  return Number.isFinite(value) ? Math.max(Math.round(value), 0) : 0;
}

/**
 * 判定のあとに起きること。
 *
 * 憑依判定ではハウリングが起きない（ルールブックの変種の規定）。代わりに、成功数が
 * 【精神】以上に届いたかを見る。
 */
export function resolveResonanceOutcome({
  possessionMode,
  successCount,
  mentality,
}: {
  possessionMode: boolean;
  successCount: number;
  mentality: number;
}): { howling: boolean; possessionReached: boolean } {
  return {
    howling: !possessionMode && successCount >= HOWLING_SUCCESS,
    possessionReached: possessionMode && meetsRequirement(successCount, mentality),
  };
}
