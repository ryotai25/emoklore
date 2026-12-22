/** 判定に要求する成功度の見せ方。 */

import {
  type ResultName,
  requiredSuccesses,
  resolveResultName,
  SUCCESS_REQUIREMENTS,
} from "../rules/success";

/**
 * 成功度を「ダブル成功以上」の形にする。
 *
 * 要求の表示は判定要求カード・要求ダイアログ・判定オプションの3箇所で要る。
 * `dice/emoklore-roll.ts` にも同じ組み立てがあるが、あちらは `dice/` から
 * `utils/` を読めない（`docs/code-design.md` の層とimportの方向）ので共有しない。
 */
export const formatSuccessRequirement = (result: ResultName): string =>
  _loc("EMOKLORE.RollOptions.AtLeast", {
    result: _loc(`EMOKLORE.Result.${result}`),
  });

/** 要求された成功数の表示。「ダブル成功以上」。指定なしは空文字 */
export const formatRequirement = (requiredSuccess: number): string =>
  requiredSuccess > 0 ? formatSuccessRequirement(resolveResultName(requiredSuccess)) : "";

/** 判定要求を作るときに、指定できる成功度と要る成功数の対 */
export const requirementChoices = (): Array<{ value: number; label: string }> =>
  SUCCESS_REQUIREMENTS.map((requirement) => ({
    value: requiredSuccesses(requirement),
    label: formatSuccessRequirement(requirement),
  }));
