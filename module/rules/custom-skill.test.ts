import { describe, expect, it } from "vitest";
import { resolveCustomSkill } from "./custom-skill";

describe("resolveCustomSkill", () => {
  it.each([
    ["base", true, false],
    ["normal", false, false],
    ["extra", false, true],
  ] as const)("区分 %s を印の有無に直す", (category, isBase, isExtra) => {
    const traits = resolveCustomSkill({
      category,
      characteristic: "physical",
      characteristicOptions: ["physical"],
    });

    expect(traits).toEqual({ isBase, isExtra, characteristic: "physical" });
  });

  const characteristicOf = (
    options: Parameters<typeof resolveCustomSkill>[0]["characteristicOptions"],
  ) =>
    resolveCustomSkill({
      category: "normal",
      characteristic: "physical",
      characteristicOptions: options,
    }).characteristic;

  it("選択中の能力値が候補にあればそのまま使う", () => {
    expect(characteristicOf(new Set(["dexterity", "physical"]))).toBe("physical");
  });

  it("候補の外に取り残されていたら先頭の候補に倒す", () => {
    expect(characteristicOf(new Set(["dexterity", "mentality"]))).toBe("dexterity");
  });

  it("候補が空なら既定の能力値に倒す", () => {
    expect(characteristicOf([])).toBe("physical");
  });
});
