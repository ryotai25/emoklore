// 判定。シートのクリックからロールが飛ぶまでを、4つの経路すべてで見る。
import { TAG } from "../lib/config.ts";
import { assertInPage, type CheckModule } from "../lib/harness.ts";

export const title = "判定";

export const run: CheckModule["run"] = async ({ page, check }) => {
  await check("技能判定がシートのクリックで飛ぶ", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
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
      },
      TAG,
    ),
  );

  await check("基本技能の見出しに ＊ が付く", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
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
      },
      TAG,
    ),
  );

  await check("技能レベルがダイス数に反映される", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
        const results = [];
        for (const level of [1, 3]) {
          await a.update({ "system.skills.search.level": level });
          // update でシートが描き直されるので、要素は毎回引き直す。
          // 掴んだままだとDOMから外れた古い要素をクリックし続けることになる
          const el = await window.__waitFor(
            () =>
              a.system.skills.search.level === level &&
              a.sheet.element.querySelector<HTMLElement>(
                "[data-roll-type=skill][data-skill=search]",
              ),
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
      },
      TAG,
    ),
  );

  await check("技能キーの綴り間違いは何も起こさない", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
        const el = a.sheet.element.querySelector<HTMLElement>(
          "[data-roll-type=skill][data-skill=search]",
        )!;
        const original = el.dataset.skill;
        el.dataset.skill = "serch";
        const before = game.messages.size;
        const errsBefore = window.__errs.length;
        el.click();
        // ここだけは条件で待てない。「何も起きない」ことを確かめているので、
        // 起きるとしたら十分な猶予を与えたうえで、起きなかったことを見る
        await new Promise((r) => setTimeout(r, 300));
        const delta = game.messages.size - before;
        const newErrs = window.__errs.slice(errsBefore);
        el.dataset.skill = original;
        // 境界の型述語を外すと、CONFIG を引いた先の分割代入が TypeError になる
        const ok = delta === 0 && newErrs.length === 0;
        return {
          ok,
          detail: ok ? "メッセージも例外も出ない" : `増分${delta} 例外${JSON.stringify(newErrs)}`,
        };
      },
      TAG,
    ),
  );

  await check("共鳴判定はダイアログを開き、閉じれば振らない", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
        const el = a.sheet.element.querySelector<HTMLElement>("[data-roll-type=resonance]");
        if (!el) return { ok: false, detail: "共鳴判定のボタンが無い" };

        // クリックからダイアログまで。強度と一致度は rules/ への入力なので、
        // 答えを得ずに振ってしまうと共鳴値も目標値も嘘になる
        const beforeCancel = game.messages.size;
        el.click();
        const findDialog = () =>
          [...foundry.applications.instances.values()].find((x) =>
            x.constructor.name.includes("Dialog"),
          );
        const dlg = await window.__waitFor(findDialog, {
          soft: true,
          label: "共鳴判定のダイアログ",
        });
        if (dlg) {
          await dlg.close();
          await window.__waitFor(() => !findDialog(), { soft: true, label: "ダイアログが閉じる" });
        }
        // キャンセル後の判定は非同期に着弾するので、その場で数えると競合する。
        // 「増えないこと」の確認なので、増えるのを待って時間切れになるのが正常
        const cancelled =
          (await window.__waitFor(
            () => (game.messages.size > beforeCancel ? game.messages.size - beforeCancel : null),
            { soft: true, timeout: 1000, label: "キャンセル後の判定" },
          )) ?? 0;

        // 引数付きの直接呼び出しはダイアログを踏まない
        const before = game.messages.size;
        await a.rollResonance(3, "none");
        const m = window.__messages().at(-1)!;
        const ok = Boolean(dlg) && cancelled === 0 && game.messages.size === before + 1;
        return {
          ok,
          detail: ok
            ? `ダイアログ→キャンセルで0件→${window.__roll(m).formula}`
            : `dialog=${Boolean(dlg)} キャンセル時${cancelled}件 増分${game.messages.size - before}`,
        };
      },
      TAG,
    ),
  );

  await check("Shift+クリックは判定オプションのダイアログを開く", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
        const el = a.sheet.element.querySelector("[data-roll-type=skill][data-skill=search]");
        if (!el) return { ok: false, detail: "〈検索〉の判定ボタンが無い" };

        const findDialog = () =>
          [...foundry.applications.instances.values()].find((x) =>
            x.constructor.name.includes("Dialog"),
          );

        const before = game.messages.size;
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
        const dlg = await window.__waitFor(findDialog, {
          soft: true,
          label: "判定オプションのダイアログ",
        });
        const inputs = dlg
          ? [...dlg.element.querySelectorAll<HTMLInputElement>("[name]")]
              .map((i) => i.name)
              .join(",")
          : "";
        if (dlg) {
          await dlg.close();
          await window.__waitFor(() => !findDialog(), { soft: true, label: "ダイアログが閉じる" });
        }

        // キャンセル後の判定は非同期に着弾するので、その場で数えると競合する。
        // 「増えないこと」の確認なので、増えるのを待って時間切れになるのが正常
        const rolled =
          (await window.__waitFor(
            () => (game.messages.size > before ? game.messages.size - before : null),
            { soft: true, timeout: 1000, label: "キャンセル後の判定" },
          )) ?? 0;

        const ok = Boolean(dlg) && inputs === "bonus,success,requirement" && rolled === 0;
        return {
          ok,
          detail: ok
            ? `入力=${inputs} キャンセルで0件`
            : `dialog=${Boolean(dlg)} 入力=${inputs} ${rolled}件`,
        };
      },
      TAG,
    ),
  );

  await check("ダイスボーナスと成功数修正が式の内訳に出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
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
      },
      TAG,
    ),
  );

  await check("要求成功数への到達がチャットに出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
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
      },
      TAG,
    ),
  );

  await check("要求がなければ到達の行は出ない", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
        const m = (await a.rollSkill({ kind: "skill", key: "search" }))!;
        const shown = await window.__waitFor(
          () => document.querySelector(`[data-message-id="${m.id}"] .dice-roll`),
          { label: "判定カードの描画" },
        );
        const row = shown.querySelector(".em-requirement");
        return {
          ok: window.__roll(m).requirementLabel === "" && !row,
          detail: row ? `余計な行: ${row.textContent.trim()}` : "行なし",
        };
      },
      TAG,
    ),
  );

  // 結果名は4〜9を「ミラクル成功」にまとめるので、対抗判定は成功数の表示が頼り
  await check("成功数が判定カードに出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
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
      },
      TAG,
    ),
  );

  await check("判定がチャット欄のモード選択に従う", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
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
            return { ok: false, detail: `DLへの限定になっていない: whisper=${posted.whisper}` };
          }
          return { ok: true, detail: `whisper=${posted.whisper.length}人（DLのみ）` };
        } finally {
          await game.settings.set("core", "messageMode", "public");
        }
      },
      TAG,
    ),
  );

  await check("モードを戻せば判定は全員に見える", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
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
      },
      TAG,
    ),
  );
};
