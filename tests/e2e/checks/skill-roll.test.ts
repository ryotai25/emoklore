// 判定。シートのクリックからロールが飛ぶまでを、4つの経路すべてで見る。
import { assertInPage } from "../lib/harness.ts";
import { test } from "../lib/test.ts";

test("判定", async ({ page, check }) => {
  await check("技能判定がシートのクリックで飛ぶ", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      await window.__openSheet(a.sheet, "play");
      const el = a.sheet.element.querySelector<HTMLElement>(
        "[data-roll-type=skill][data-skill=search]",
      );
      if (!el) return { ok: false, detail: "〈検索〉の判定ボタンが無い" };
      const before = game.messages.size;
      el.click();
      await window.__waitFor(() => game.messages.size > before, {
        soft: true,
        label: "技能判定のメッセージ",
      });
      const m = window.__messages().at(-1)!;
      const ok =
        game.messages.size === before + 1 &&
        (m?.flavor ?? "").includes(CONFIG.EMOKLORE.skills.search.label);
      return {
        ok,
        detail: ok
          ? `${m.flavor} ${window.__roll(m).formula}`
          : `増分${game.messages.size - before} flavor=${m?.flavor}`,
      };
    }),
  );

  await check("基本技能の見出しに ＊ が付く", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      const el = a.sheet.element.querySelector<HTMLElement>(
        "[data-roll-type=base-skill][data-skill=survival]",
      );
      if (!el) return { ok: false, detail: "〈＊生存〉の判定ボタンが無い" };
      const before = game.messages.size;
      el.click();
      await window.__waitFor(() => game.messages.size > before, {
        soft: true,
        label: "基本技能のメッセージ",
      });
      const m = window.__messages().at(-1)!;
      // ＊ は SkillRollContext の isBase から出る。base の受け渡しが切れると消える
      const marked = _loc("EMOKLORE.Format.baseSkill", {
        name: CONFIG.EMOKLORE.baseSkills.survival.label,
      });
      const ok = game.messages.size === before + 1 && (m?.flavor ?? "").includes(marked);
      return { ok, detail: ok ? m.flavor : `flavor=${m?.flavor}（${marked} が無い）` };
    }),
  );

  await check("技能レベルがダイス数に反映される", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      const results = [];
      for (const level of [1, 3]) {
        await a.update({ "system.skills.search.level": level });
        // update でシートが描き直されるので、要素は毎回引き直す。
        // 掴んだままだとDOMから外れた古い要素をクリックし続けることになる
        const el = await window.__waitFor(
          () =>
            a.system.skills.search.level === level &&
            a.sheet.element.querySelector<HTMLElement>("[data-roll-type=skill][data-skill=search]"),
          { label: "技能レベルの反映" },
        );
        const before = game.messages.size;
        el.click();
        await window.__waitFor(() => game.messages.size > before, {
          soft: true,
          label: "判定のメッセージ",
        });
        const term = window.__messages().at(-1)?.rolls[0]?.terms[0];
        results.push(term instanceof foundry.dice.terms.DiceTerm ? (term.number ?? 0) : 0);
      }
      // レベルが上がればダイスが増える。ここが動かないと判定の根幹が壊れている
      const ok = results[0]! < results[1]!;
      return {
        ok,
        detail: ok
          ? `Lv1→${results[0]}個 Lv3→${results[1]}個`
          : `ダイス数が増えない: ${results.join(" / ")}`,
      };
    }),
  );

  await check("技能キーの綴り間違いは何も起こさない", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      const el = a.sheet.element.querySelector<HTMLElement>(
        "[data-roll-type=skill][data-skill=search]",
      )!;
      const original = el.dataset.skill;
      el.dataset.skill = "serch";
      const before = game.messages.size;
      el.click();
      el.dataset.skill = original;
      // 「何も起きない」ことは条件で待てない。あとから振った判定が出たときに、
      // それしか増えていないことを見る。境界の型述語を外すと、CONFIG を引いた先の
      // 分割代入が TypeError になり、テスト全体が落ちる
      await a.rollSkill({ kind: "skill", key: "search" });
      const delta = game.messages.size - before - 1;
      return { ok: delta === 0, detail: `余計なメッセージ${delta}件` };
    }),
  );

  await check("共鳴判定はダイアログを開き、閉じれば振らない", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      const el = a.sheet.element.querySelector<HTMLElement>("[data-roll-type=resonance]");
      if (!el) return { ok: false, detail: "共鳴判定のボタンが無い" };

      // クリックからダイアログまで。強度と一致度は rules/ への入力なので、
      // 答えを得ずに振ってしまうと共鳴値も目標値も嘘になる
      const beforeCancel = game.messages.size;
      const dialog = await window.__opened("Dialog", () => el.click());
      await dialog.close();
      await window.__closed(dialog);

      // 引数付きの直接呼び出しはダイアログを踏まない。キャンセルしたほうが振っていれば
      // こちらより先に届くので、増えたのが1件だけなら振っていない
      await a.rollResonance(3, "none");
      const m = window.__messages().at(-1)!;
      const cancelled = game.messages.size - beforeCancel - 1;
      const ok = cancelled === 0;
      return {
        ok,
        detail: ok
          ? `ダイアログ→キャンセルで0件→${window.__roll(m).formula}`
          : `キャンセル時${cancelled}件`,
      };
    }),
  );

  await check("Shift+クリックは判定オプションのダイアログを開く", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      const el = a.sheet.element.querySelector("[data-roll-type=skill][data-skill=search]");
      if (!el) return { ok: false, detail: "〈検索〉の判定ボタンが無い" };

      const before = game.messages.size;
      const dialog = await window.__opened("Dialog", () =>
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })),
      );
      const inputs = [...dialog.element.querySelectorAll<HTMLInputElement>("[name]")]
        .map((i) => i.name)
        .join(",");
      await dialog.close();
      await window.__closed(dialog);

      // キャンセルしたほうが振っていれば、あとから振ったこちらより先に届く
      await a.rollSkill({ kind: "skill", key: "search" });
      const rolled = game.messages.size - before - 1;

      const ok = inputs === "bonus,success,requirement" && rolled === 0;
      return {
        ok,
        detail: ok ? `入力=${inputs} キャンセルで0件` : `入力=${inputs} ${rolled}件`,
      };
    }),
  );

  await check("ダイスボーナスと成功数修正が式の内訳に出る", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      // レベルは前のチェックが動かすので、その場で読んで期待値を組む
      const level = a.system.skills.search.level;
      const m = (await a.rollSkill(
        { kind: "skill", key: "search" },
        {},
        { bonus: 3, success: 1, target: -1 },
      ))!;
      const roll = window.__roll(m);
      const ok =
        roll.dmFormula.startsWith(`(${level}+3)DM≦(`) &&
        roll.dmFormula.endsWith("-1)") &&
        roll.successMod === 1;
      return { ok, detail: `${roll.dmFormula} 成功数修正${roll.successMod}` };
    }),
  );

  await check("要求成功数への到達がチャットに出る", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      const ref = { kind: "skill", key: "search" } as const;
      // ダイスは出目1固定（クリティカル）で1個あたり成功数2。レベル3なら6で、
      // トリプル要求には届き、ミラクル要求（7以上）には届かない
      const met = (await a.rollSkill(ref, { requiredSuccess: 3 }))!;
      const missed = (await a.rollSkill(ref, { requiredSuccess: 7 }))!;

      const shown = await window.__waitFor(
        () => document.querySelector(`[data-message-id="${missed.id}"] .em-requirement`),
        { soft: true, label: "到達表示の描画" },
      );

      const labelOf = (key: string, result: string) =>
        _loc(`EMOKLORE.RollOptions.${key}`, {
          requirement: _loc("EMOKLORE.RollOptions.AtLeast", {
            result: _loc(`EMOKLORE.Result.${result}`),
          }),
        });
      const ok =
        window.__roll(met).requirementLabel === labelOf("Met", "triple") &&
        window.__roll(missed).requirementLabel === labelOf("Missed", "miracle") &&
        Boolean(shown);
      return {
        ok,
        detail: `${window.__roll(met).requirementLabel} / ${window.__roll(missed).requirementLabel} 描画=${Boolean(shown)}`,
      };
    }),
  );

  await check("要求がなければ到達の行は出ない", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      const m = (await a.rollSkill({ kind: "skill", key: "search" }))!;
      const shown = await window.__cardElement(m.id, ".dice-roll");
      const row = shown.querySelector(".em-requirement");
      return {
        ok: window.__roll(m).requirementLabel === "" && !row,
        detail: row ? `余計な行: ${row.textContent.trim()}` : "行なし",
      };
    }),
  );

  // 結果名は4〜9を「ミラクル成功」にまとめるので、対抗判定は成功数の表示が頼り
  await check("成功数が判定カードに出る", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      const m = (await a.rollSkill({ kind: "skill", key: "search" }))!;
      const shown = await window.__waitFor(
        () => document.querySelector(`[data-message-id="${m.id}"] .em-success-count`),
        { soft: true, label: "成功数の描画" },
      );
      const count = window.__roll(m).successCount;
      const text = shown?.textContent.trim() ?? "";
      return {
        ok: count > 0 && text.includes(String(count)),
        detail: `成功数${count} 表示「${text}」`,
      };
    }),
  );

  await check("判定がチャット欄のモード選択に従う", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      await game.settings.set("core", "messageMode", "gm");
      try {
        const before = game.messages.size;
        a.sheet.element
          .querySelector<HTMLElement>("[data-roll-type=skill][data-skill=search]")!
          .click();
        await window.__waitFor(() => game.messages.size > before, { label: "判定のメッセージ" });

        const posted = window.__messages().at(-1)!;
        const gmIds = window.__gmIds();
        const whispered = gmIds.length > 0 && gmIds.every((id) => posted.whisper.includes(id));
        if (!whispered) {
          return {
            ok: false,
            detail: `DLへの限定になっていない: whisper=${posted.whisper.join()}`,
          };
        }
        return { ok: true, detail: `whisper=${posted.whisper.length}人（DLのみ）` };
      } finally {
        await game.settings.set("core", "messageMode", "public");
      }
    }),
  );

  await check("モードを戻せば判定は全員に見える", () =>
    assertInPage(page, async () => {
      const a = window.__fx.char();
      const before = game.messages.size;
      a.sheet.element
        .querySelector<HTMLElement>("[data-roll-type=skill][data-skill=search]")!
        .click();
      await window.__waitFor(() => game.messages.size > before, { label: "判定のメッセージ" });

      const posted = window.__messages().at(-1)!;
      return {
        ok: posted.whisper.length === 0 && posted.blind === false,
        detail: `whisper=${posted.whisper.length}件 blind=${posted.blind}`,
      };
    }),
  );
});
