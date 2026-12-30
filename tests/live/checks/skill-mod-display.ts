// 技能タブの効果修正の可視化。実効値のセル・強調・ツールチップの配線を見る。
// 帰属の突き合わせそのものは utils/effect-breakdown.test.ts（vitest）が持ち、
// ここで見るのは効果を乗せたときに画面がそのとおり変わるか。
import { TAG } from "../lib/config.ts";
import { assertInPage, type CheckModule } from "../lib/harness.ts";

export const title = "技能タブの修正表示";

export const run: CheckModule["run"] = async ({ page, check }) => {
  await check("判定値修正が実効値でセルに乗り、強調と内訳が付く", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        await sheet.render(true);
        await window.__waitFor(
          () => sheet.rendered && sheet.element?.querySelector(".em-skill-row"),
          {
            label: "シートの描画",
          },
        );
        await window.__setMode(sheet, "play");

        const base = actor.system.skills.search.target;
        const cell = () =>
          sheet.element.querySelector<HTMLElement>('.em-skill-row[data-skill="search"] .em-target');
        const before = cell()?.textContent.trim();

        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          {
            name: `${tag}_集中`,
            system: {
              changes: [
                { key: "system.skills.search.mod.target", type: "add", value: 2, phase: "initial" },
              ],
            },
          },
        ]);
        try {
          await window.__waitFor(() => cell()?.textContent.trim() === String(base + 2), {
            soft: true,
            label: "実効値の反映",
          });
          const applied = cell();
          const shown = applied?.textContent.trim();
          const highlighted = applied?.classList.contains("em-mod-mark") ?? false;
          const tooltip = applied?.dataset.tooltipHtml ?? "";
          const named = tooltip.includes("集中") && tooltip.includes("+2");

          // 編集モードは組み立ての画面なので基準値のまま
          await window.__setMode(sheet, "edit");
          const editCell = sheet.element.querySelector(
            '.em-skill-row--edit[data-skill="search"] .em-target',
          );
          const editBase = editCell?.textContent.trim() === String(base);
          await window.__setMode(sheet, "play");

          const ok =
            before === String(base) &&
            shown === String(base + 2) &&
            highlighted &&
            named &&
            editBase;
          return {
            ok,
            detail: `判定値 ${before} → ${shown}（強調=${highlighted} 内訳に効果名と金額=${named} 編集は基準値のまま=${editBase}）`,
          };
        } finally {
          await effect!.delete();
        }
      },
      TAG,
    ),
  );

  await check("能力値に掛かる効果は能力値アイコンに色が付き、行の数字には付かない", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "play");

        const chc = actor.system.skills.search.characteristic;
        // 色を付ける場所は効果が掛かっている対象。能力値なら、その能力値のアイコン
        // （技能の行とサイドバーの両方）で、行のLvや判定値には付けない
        const row = () => sheet.element.querySelector('.em-skill-row[data-skill="search"]');
        const icon = () => row()?.querySelector<HTMLElement>(".em-skill-row__stat.em-mod-mark");
        const side = () =>
          sheet.element.querySelector(`.em-stat-tile[data-characteristic="${chc}"] .em-mod-mark`);

        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          {
            name: `${tag}_号令`,
            system: {
              changes: [
                {
                  key: `system.characteristics.${chc}.mod.bonus`,
                  type: "add",
                  value: 1,
                  phase: "initial",
                },
              ],
            },
          },
        ]);
        try {
          await window.__waitFor(() => icon(), { soft: true, label: "アイコンの色付け" });
          const marked = !!icon() && !!side();
          const up = marked && !icon()!.classList.contains("em-mod-mark--down");
          const plainRow = !row()?.querySelector(
            ".em-skill-row__level.em-mod-mark, .em-target.em-mod-mark",
          );
          const iconTip = icon()?.dataset.tooltipHtml ?? "";
          // 行の数字は色を付けないが、効果込みの値の内訳は引き続き数字のツールチップで読める
          const tooltip =
            row()?.querySelector<HTMLElement>(".em-target")?.dataset.tooltipHtml ?? "";
          const level = actor.system.skills.search.level;
          const dice = _loc("EMOKLORE.Effect.Breakdown.Dice", {
            base: level,
            effective: level + 1,
          });
          const named =
            iconTip.includes("号令") && tooltip.includes(dice) && tooltip.includes("号令");
          return {
            ok: marked && up && plainRow && named,
            detail: `アイコンの印=${marked}（上昇=${up}） 行の数字は素=${plainRow} 内訳に効果名=${named}（能力値=${chc}）`,
          };
        } finally {
          await effect!.delete();
        }
      },
      TAG,
    ),
  );

  await check("系統に掛かる効果は見出しに色が付き、下がっていれば下降の色になる", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "play");

        const { group } = CONFIG.EMOKLORE.skills.search;
        // 見出しは系統の枠の先頭。search の行が入っている枠から引く
        const label = () =>
          sheet.element
            .querySelector('.em-skill-row[data-skill="search"]')
            ?.closest(".em-skill-group")
            ?.querySelector<HTMLElement>(".em-skill-group__label");

        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          {
            name: `${tag}_動揺`,
            system: {
              changes: [
                {
                  key: `system.skillGroups.${group}.mod.target`,
                  type: "add",
                  value: -1,
                  phase: "initial",
                },
              ],
            },
          },
        ]);
        try {
          await window.__waitFor(() => label()?.classList.contains("em-mod-mark") ?? false, {
            soft: true,
            label: "見出しの色付け",
          });
          const marked = label()?.classList.contains("em-mod-mark") ?? false;
          const down = label()?.classList.contains("em-mod-mark--down") ?? false;
          const named = (label()?.dataset.tooltipHtml ?? "").includes("動揺");
          const plainRow = !sheet.element.querySelector(
            '.em-skill-row[data-skill="search"] .em-target.em-mod-mark',
          );
          return {
            ok: marked && down && named && plainRow,
            detail: `見出しの印=${marked}（下降=${down}） 内訳に効果名=${named} 行の数字は素=${plainRow}（系統=${group}）`,
          };
        } finally {
          await effect!.delete();
        }
      },
      TAG,
    ),
  );

  await check("技能ひとつを狙った効果は行の数字に色が付き、増減で色が変わる", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "play");

        const row = () => sheet.element.querySelector('.em-skill-row[data-skill="search"]');
        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          {
            name: `${tag}_混乱`,
            system: {
              changes: [
                {
                  key: "system.skills.search.mod.target",
                  type: "add",
                  value: -2,
                  phase: "initial",
                },
                { key: "system.skills.search.mod.bonus", type: "add", value: 1, phase: "initial" },
              ],
            },
          },
        ]);
        try {
          await window.__waitFor(() => row()?.querySelector(".em-target.em-mod-mark"), {
            soft: true,
            label: "行の色付け",
          });
          const target = row()?.querySelector(".em-target");
          const level = row()?.querySelector(".em-skill-row__level");
          const targetDown = target?.classList.contains("em-mod-mark--down") ?? false;
          const levelUp =
            (level?.classList.contains("em-mod-mark") ?? false) &&
            !level?.classList.contains("em-mod-mark--down");
          return {
            ok: targetDown && levelUp,
            detail: `判定値-2は下降の色=${targetDown} ／ ダイス+1は上昇の色=${levelUp}`,
          };
        } finally {
          await effect!.delete();
        }
      },
      TAG,
    ),
  );

  await check("基本技能の行にも実効値と強調が乗る", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "play");

        const base = actor.system.baseSkills.knowledge.target;
        // 基本技能のキーは技能グループと同じ綴りなので、判定の引き方まで見て行を特定する
        const cell = () =>
          sheet.element
            .querySelector('.em-skill-row a[data-roll-type="base-skill"][data-skill="knowledge"]')
            ?.closest(".em-skill-row")
            ?.querySelector<HTMLElement>(".em-target");

        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          {
            name: `${tag}_下調べ`,
            system: {
              changes: [
                {
                  key: "system.baseSkills.knowledge.mod.target",
                  type: "add",
                  value: 1,
                  phase: "initial",
                },
              ],
            },
          },
        ]);
        try {
          await window.__waitFor(() => cell()?.textContent.trim() === String(base + 1), {
            soft: true,
            label: "基本技能の行への反映",
          });
          const applied = cell();
          const ok =
            applied?.textContent.trim() === String(base + 1) &&
            applied.classList.contains("em-mod-mark") &&
            (applied.dataset.tooltipHtml ?? "").includes("下調べ");
          return {
            ok,
            detail: `基本技能の判定値 ${base} → ${applied?.textContent.trim()}（強調=${applied?.classList.contains("em-mod-mark")}）`,
          };
        } finally {
          await effect!.delete();
        }
      },
      TAG,
    ),
  );

  await check("効果を無効にすると基準値と素の表示に戻る", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "play");

        const base = actor.system.skills.search.target;
        const cell = () =>
          sheet.element.querySelector<HTMLElement>('.em-skill-row[data-skill="search"] .em-target');

        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          {
            name: `${tag}_一時強化`,
            system: {
              changes: [
                { key: "system.skills.search.mod.target", type: "add", value: 2, phase: "initial" },
              ],
            },
          },
        ]);
        try {
          await window.__waitFor(() => cell()?.classList.contains("em-mod-mark") ?? false, {
            soft: true,
            label: "強調の描画",
          });
          const armed = cell()?.classList.contains("em-mod-mark") ?? false;

          await effect!.update({ disabled: true });
          await window.__waitFor(() => cell() && !cell()!.classList.contains("em-mod-mark"), {
            soft: true,
            label: "強調の解除",
          });
          const plain = cell();
          const ok =
            armed &&
            plain?.textContent.trim() === String(base) &&
            !plain?.classList.contains("em-mod-mark") &&
            plain?.dataset.tooltipHtml === undefined;
          return {
            ok,
            detail: `強調 付与=${armed} → 無効化で解除=${!plain?.classList.contains("em-mod-mark")}、値=${plain?.textContent.trim()}（基準${base}）`,
          };
        } finally {
          await effect!.delete();
        }
      },
      TAG,
    ),
  );

  await check("NPCの技能タブでも同じ表示が乗る", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_npc`, "npc");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "play");
        sheet.changeTab("skills", "primary");

        const base = actor.system.skills.search.target;
        const cell = () =>
          sheet.element.querySelector('.em-skill-row[data-skill="search"] .em-target');

        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          {
            name: `${tag}_npc強化`,
            system: {
              changes: [
                { key: "system.skills.search.mod.target", type: "add", value: 2, phase: "initial" },
              ],
            },
          },
        ]);
        try {
          await window.__waitFor(() => cell()?.textContent.trim() === String(base + 2), {
            soft: true,
            label: "実効値の反映",
          });
          const applied = cell();
          const ok =
            applied?.textContent.trim() === String(base + 2) &&
            applied.classList.contains("em-mod-mark");
          return {
            ok,
            detail: `判定値 ${base} → ${applied?.textContent.trim()}（強調=${applied?.classList.contains("em-mod-mark")}）`,
          };
        } finally {
          await effect!.delete();
        }
      },
      TAG,
    ),
  );

  await check("@参照の効果値も金額つきで内訳に出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "play");

        const base = actor.system.skills.search.target;
        const level = actor.system.skills.search.level;
        const cell = () =>
          sheet.element.querySelector<HTMLElement>('.em-skill-row[data-skill="search"] .em-target');

        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          {
            name: `${tag}_練達`,
            system: {
              changes: [
                {
                  key: "system.skills.search.mod.target",
                  type: "add",
                  value: "@skills.search.level",
                  phase: "initial",
                },
              ],
            },
          },
        ]);
        try {
          await window.__waitFor(() => cell()?.textContent.trim() === String(base + level), {
            soft: true,
            label: "式の評価と反映",
          });
          const applied = cell();
          // 金額はセルの差分と同じ評価を通る。ずれていたら効果名だけになるので、
          // 「+レベル」が出ていること自体が突き合わせの成立を意味する
          const tooltip = applied?.dataset.tooltipHtml ?? "";
          const ok =
            applied?.textContent.trim() === String(base + level) &&
            tooltip.includes(`+${level}`) &&
            tooltip.includes("練達");
          return {
            ok,
            detail: `判定値 ${base} → ${applied?.textContent.trim()}（内訳に +${level} と効果名=${ok}）`,
          };
        } finally {
          await effect!.delete();
        }
      },
      TAG,
    ),
  );
};
