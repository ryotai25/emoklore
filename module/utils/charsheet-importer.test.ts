import { describe, expect, it } from "vitest";
import {
  buildLabelIndex,
  parseEmotions,
  parseKana,
  parseSkills,
  validateCharSheetJSON,
} from "./charsheet-importer";

// CONFIG.EMOKLORE の一部を模したもの。実物と同じく label は翻訳済みの文字列が入る
const emotions = buildLabelIndex({
  anger: { label: "怒り" },
  sorrow: { label: "哀しみ" },
  joy: { label: "喜び" },
  guilt: { label: "罪悪感" },
});

const skillIndex = {
  skills: buildLabelIndex({
    search: { label: "検索" },
    taste: { label: "毒見" },
    strongLuck: { label: "強運" },
    specializedKnowledge: { label: "専門知識" },
    secretTechnique: { label: "奥義" },
  }),
  baseSkills: buildLabelIndex({
    investigation: { label: "調査" },
    treatment: { label: "手当て" },
  }),
};

describe("buildLabelIndex", () => {
  it("表示名からキーを引ける形に反転する", () => {
    expect(buildLabelIndex({ search: { label: "検索" } })).toEqual({ 検索: "search" });
  });

  it("空の定義は空の索引になる", () => {
    expect(buildLabelIndex({})).toEqual({});
  });
});

describe("parseKana", () => {
  it("メモ欄のふりがなの行を拾う", () => {
    const memo = "ふりがな:くが　あかり\n共鳴感情・表: 怒り(情念)";

    expect(parseKana(memo)).toBe("くが　あかり");
  });

  it("全角コロンでも拾う", () => {
    expect(parseKana("ふりがな：てすと")).toBe("てすと");
  });

  it("記載が無ければ空文字", () => {
    expect(parseKana("共鳴感情・表: 怒り")).toBe("");
  });

  // 空の「ふりがな:」だけが入っていることがある。空白しか無ければ拾わない
  it("値が空白だけなら空文字", () => {
    expect(parseKana("ふりがな:   \n次の行")).toBe("");
  });
});

describe("parseEmotions", () => {
  it("表・裏・ルーツをキーに変換する", () => {
    const memo = "共鳴感情・表: 怒り(情念)\n共鳴感情・裏: 哀しみ\n共鳴感情・ルーツ: 喜び";

    expect(parseEmotions(memo, emotions)).toEqual({
      emotions: { surface: "anger", hidden: "sorrow", root: "joy" },
      unrecognized: [],
    });
  });

  it("全角コロンと中黒の異体字も拾う", () => {
    expect(parseEmotions("共鳴感情·表：怒り", emotions).emotions.surface).toBe("anger");
  });

  it.each([
    ["半角括弧", "共鳴感情・表: 罪悪感(傷)"],
    ["全角括弧", "共鳴感情・表: 罪悪感（傷）"],
  ])("属性の括弧書きは無視する（%s）", (_name, memo) => {
    expect(parseEmotions(memo, emotions).emotions.surface).toBe("guilt");
  });

  it("記載のない欄は設定しない", () => {
    const result = parseEmotions("共鳴感情・表: 怒り", emotions);

    expect(result.emotions).toEqual({ surface: "anger" });
    expect(result.unrecognized).toEqual([]);
  });

  it("未知のラベルは取り込まず unrecognized に集める", () => {
    // 「悲しみ」は表記ゆれ（正しくは「哀しみ」）
    const result = parseEmotions("共鳴感情・表: 怒り\n共鳴感情・裏: 悲しみ", emotions);

    expect(result.emotions).toEqual({ surface: "anger" });
    expect(result.emotions.hidden).toBeUndefined();
    expect(result.unrecognized).toEqual(["悲しみ"]);
  });

  it("共鳴感情の記載がまったくなければ空", () => {
    expect(parseEmotions("ただのメモ", emotions)).toEqual({ emotions: {}, unrecognized: [] });
  });
});

describe("parseSkills", () => {
  it("ダイス数がそのまま技能レベルになる", () => {
    expect(parseSkills("2DM<=4 〈検索〉", skillIndex).skills).toEqual({ search: 2 });
  });

  it("★のエクストラ技能も記号を外して引く", () => {
    expect(parseSkills("1DM<=2 〈★強運〉", skillIndex).skills).toEqual({ strongLuck: 1 });
  });

  it("＊の基本技能は常にレベル1", () => {
    expect(parseSkills("1DM<=5 〈＊調査〉", skillIndex).baseSkills).toEqual({ investigation: 1 });
  });

  // 保管所の出力は全角括弧、シートの表示はコロン。どちらも受ける
  it.each([
    ["全角括弧（保管所の実際の出力）", "3DM<=8 〈専門知識（考古学）〉"],
    ["半角括弧", "3DM<=8 〈専門知識(考古学)〉"],
    ["全角コロン（シートの表示形式）", "3DM<=8 〈専門知識：考古学〉"],
    ["半角コロン", "3DM<=8 〈専門知識:考古学〉"],
  ])("特化名を技能名から切り離す（%s）", (_name, line) => {
    const result = parseSkills(line, skillIndex);

    expect(result.skills).toEqual({ specializedKnowledge: 3 });
    expect(result.specializations).toEqual({ specializedKnowledge: "考古学" });
  });

  it("記号と特化名が両方付いていても引ける", () => {
    const result = parseSkills("3DM<=8 〈★奥義（ああ）〉", skillIndex);

    expect(result.skills).toEqual({ secretTechnique: 3 });
    expect(result.specializations).toEqual({ secretTechnique: "ああ" });
  });

  it("特化名が空でも技能は取り込む", () => {
    const result = parseSkills("3DM<=8 〈専門知識（）〉", skillIndex);

    expect(result.skills).toEqual({ specializedKnowledge: 3 });
    expect(result.specializations).toEqual({});
  });

  it("技能レベルは0〜3に丸める", () => {
    expect(parseSkills("9DM<=4 〈検索〉", skillIndex).skills).toEqual({ search: 3 });
  });

  it("索引に無い技能は取り込まず unrecognized に集める", () => {
    // 「毒味」は表記ゆれ（正しくは「毒見」）
    const result = parseSkills("2DM<=4 〈検索〉\n1DM<=7 〈毒味〉", skillIndex);

    expect(result.skills).toEqual({ search: 2 });
    expect(result.unrecognized).toEqual(["毒味"]);
  });

  it("未知の基本技能は＊付きで報告する", () => {
    expect(parseSkills("1DM<=5 〈＊未知〉", skillIndex).unrecognized).toEqual(["＊未知"]);
  });

  it("共鳴の行は変数を含むので拾わない", () => {
    expect(parseSkills("{共鳴}DM<={強度} 〈∞共鳴〉", skillIndex).skills).toEqual({});
  });

  // 索引をそのまま引くと、プロトタイプのメソッドがキーとして返る
  it("プロトタイプのキーと同じ名前の技能は unrecognized に集める", () => {
    const result = parseSkills("2DM<=4 〈constructor〉", skillIndex);

    expect(result.skills).toEqual({});
    expect(result.unrecognized).toEqual(["constructor"]);
  });

  it("技能の記載がまったくなければ空", () => {
    expect(parseSkills("ただのメモ", skillIndex)).toEqual({
      skills: {},
      specializations: {},
      baseSkills: {},
      unrecognized: [],
    });
  });
});

describe("validateCharSheetJSON", () => {
  const characteristics = buildLabelIndex({ physical: { label: "身体" } });
  const validate = (json: string) => validateCharSheetJSON(json, characteristics);
  const validateData = (data: unknown) => validate(JSON.stringify({ kind: "character", data }));

  it("JSONとして壊れていれば弾く", () => {
    expect(validate("{ではない")).toEqual({
      valid: false,
      error: "EMOKLORE.Import.ErrorInvalidJSON",
    });
  });

  it("オブジェクトでなければ弾く", () => {
    expect(validate('"文字列"')).toEqual({
      valid: false,
      error: "EMOKLORE.Import.ErrorInvalidKind",
    });
    expect(validate("null")).toEqual({
      valid: false,
      error: "EMOKLORE.Import.ErrorInvalidKind",
    });
  });

  it("kind が character でなければ弾く", () => {
    expect(validate('{"kind":"memo","data":{}}')).toEqual({
      valid: false,
      error: "EMOKLORE.Import.ErrorInvalidKind",
    });
  });

  it("data が無ければ弾く", () => {
    expect(validate('{"kind":"character"}')).toEqual({
      valid: false,
      error: "EMOKLORE.Import.ErrorMissingData",
    });
  });

  it("kind と data があれば通す", () => {
    const json = '{"kind":"character","data":{"name":"名無し"}}';

    expect(validate(json)).toEqual({
      valid: true,
      data: { kind: "character", data: { name: "名無し" } },
    });
  });

  // params や status は保管所の出力に必ずあるとは限らない。ここで弾かずに通し、
  // 取り込み側が持っているものだけ拾う（無い項目で例外にしない）
  it("params や status が無くても通す", () => {
    const result = validate('{"kind":"character","data":{}}');

    expect(result.valid).toBe(true);
  });

  // 要素を確かめずに回すと、label を引いたところで TypeError になる
  it.each([
    ["params の要素が null", { params: [null] }],
    ["params が配列でない", { params: { label: "身体", value: "5" } }],
    ["status の要素に label が無い", { status: [{ value: 9 }] }],
    ["memo が文字列でない", { memo: 1 }],
    ["commands が文字列でない", { commands: ["2DM<=4 〈検索〉"] }],
  ])("形が違えば弾く（%s）", (_name, data) => {
    expect(validateData(data)).toEqual({
      valid: false,
      error: "EMOKLORE.Import.ErrorInvalidFormat",
    });
  });

  it("data が配列なら弾く", () => {
    expect(validateData([])).toEqual({
      valid: false,
      error: "EMOKLORE.Import.ErrorMissingData",
    });
  });

  // 通すと NaN が Actor#update に渡る
  it.each([
    ["能力値", { params: [{ label: "身体", value: "abc" }] }],
    ["能力値が空", { params: [{ label: "身体" }] }],
    ["HP", { status: [{ label: "HP", value: "abc", max: 9 }] }],
    ["共鳴", { status: [{ label: "共鳴", value: null, max: 9 }] }],
  ])("取り込む数値が読めなければ弾く（%s）", (_name, data) => {
    expect(validateData(data)).toEqual({
      valid: false,
      error: "EMOKLORE.Import.ErrorInvalidNumber",
    });
  });

  it("数でも数字の文字列でも通す", () => {
    expect(validateData({ params: [{ label: "身体", value: "5" }] }).valid).toBe(true);
    expect(validateData({ params: [{ label: "身体", value: 5 }] }).valid).toBe(true);
  });

  it("取り込まない項目の値は見ない", () => {
    const data = {
      params: [{ label: "強度", value: "" }],
      status: [{ label: "正気度", value: "abc" }],
    };

    expect(validateData(data).valid).toBe(true);
  });
});
