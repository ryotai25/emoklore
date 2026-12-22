import { describe, expect, it } from "vitest";
import { resolveSkillRef, resolveSkillRefValue } from "./skill-ref";

describe("resolveSkillRef", () => {
  it("種別ごとの表に居るキーを参照に変える", () => {
    expect(resolveSkillRef({ kind: "skill", key: "endurance" })).toEqual({
      kind: "skill",
      key: "endurance",
    });
    expect(resolveSkillRef({ kind: "base", key: "survival" })).toEqual({
      kind: "base",
      key: "survival",
    });
  });

  it.each([
    ["もう一方の表のキー", "base", "endurance"],
    ["表に無いキー", "skill", "nonexistent"],
    ["未知の種別", "custom", "endurance"],
    ["種別が無い", undefined, "endurance"],
    ["キーが無い", "skill", undefined],
  ])("確かめられなければ null（%s）", (_name, kind, key) => {
    expect(resolveSkillRef({ kind, key })).toBeNull();
  });
});

describe("resolveSkillRefValue", () => {
  it("「経路:キー」を参照に変える", () => {
    expect(resolveSkillRefValue("base:survival")).toEqual({ kind: "base", key: "survival" });
  });

  it.each(["", "endurance", "other:endurance", "skill:"])("読めなければ null（%j）", (value) => {
    expect(resolveSkillRefValue(value)).toBeNull();
  });
});
