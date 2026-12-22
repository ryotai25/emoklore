// カスタム技能。Itemとして作られ、アクター側のミラー越しに判定・効果へ繋がるか。
//
// ここは「保存はItem、判定に効く値はアクターのミラー」という二段構えなので、
// どちらか片方だけ見ても意味がない。作る・振る・レベルを変える・消す のそれぞれで
// 両側が噛み合っていることを確かめる。
import { TAG } from "../lib/config.ts";
import { assertInPage, type CheckModule } from "../lib/harness.ts";

export const title = "カスタム技能";

export const run: CheckModule["run"] = async ({ page, check }) => {
  await check("技能アイテムを作るとミラーが揃う", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const [item] = await actor.createEmbeddedDocuments("Item", [
          {
            name: `${tag}_忍術`,
            type: "skill",
            system: {
              category: "extra",
              characteristicOptions: ["dexterity", "physical"],
              characteristic: "dexterity",
              group: "athletic",
              level: 2,
            },
          },
        ]);

        const entry = actor.system.customSkills[item!.id];
        // ミラーは保存しない。保存データに出ていたら二重管理になっている
        const saved = JSON.stringify(actor.toObject().system).includes("customSkills");
        const ok =
          !!entry &&
          !saved &&
          entry.level === 2 &&
          entry.isExtra === true &&
          entry.target === 2 + actor.system.characteristics.dexterity.value;

        return {
          ok,
          detail: ok
            ? `Lv${entry.level} 目標値${entry.target}（保存データには出ない）`
            : `entry=${JSON.stringify(entry)} savedにcustomSkills=${saved}`,
        };
      },
      TAG,
    ),
  );

  await check("ベース区分はレベルを持たず能力値がそのまま目標値になる", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        // レベル3を入れてもベース区分なら無視されること
        const [item] = await actor.createEmbeddedDocuments("Item", [
          {
            name: `${tag}_結界術`,
            type: "skill",
            system: {
              category: "base",
              characteristicOptions: ["intelligence"],
              characteristic: "intelligence",
              level: 3,
            },
          },
        ]);

        const entry = actor.system.customSkills[item!.id]!;
        const expected = actor.system.characteristics.intelligence.value;
        const ok = entry.level === 1 && entry.target === expected && entry.isBase === true;

        return {
          ok,
          detail: ok
            ? `Lv${entry.level} 目標値${entry.target}（保存レベル3は無視）`
            : `Lv${entry.level} 目標値${entry.target} 期待${expected}`,
        };
      },
      TAG,
    ),
  );

  await check("シートに行が出て、区分ごとに置き場所が変わる", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_char`, "character").sheet;
        await sheet.render(true);
        await window.__waitFor(() => sheet.rendered, { label: "シートの描画" });

        await window.__setMode(sheet, "play");
        // 閲覧: どの区分も同じ行の形で並ぶ。通常・エクストラは Lv の段を持ち、
        // ベースはレベルを持たないので段が無い。区別はそこで付ける
        const playRows = sheet.element.querySelectorAll(
          ".em-skill-row:has(.em-pips__pip) a[data-roll-type=custom-skill]",
        ).length;
        const playChips = sheet.element.querySelectorAll(
          ".em-skill-row:not(:has(.em-pips__pip)) a[data-roll-type=custom-skill]",
        ).length;

        await window.__setMode(sheet, "edit");
        // 編集: 区分によらず全部が行として出る（編集・削除の口が要るため）
        const editRows = sheet.element.querySelectorAll(".em-skill-row--custom").length;
        const controls = sheet.element.querySelectorAll(
          ".em-skill-row--custom [data-action=deleteDoc]",
        ).length;
        await window.__setMode(sheet, "play");

        const ok = playRows === 1 && playChips === 1 && editRows === 2 && controls === 2;
        return {
          ok,
          detail: ok
            ? `閲覧: レベルつき1・ベース1／編集: 行2（削除ボタン2）`
            : `閲覧 レベルつき${playRows} ベース${playChips}／編集 行${editRows} 操作${controls}`,
        };
      },
      TAG,
    ),
  );

  await check("段入力がアイテムに書かれ、アクターには残らない", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        const item = actor.itemTypes.skill!.find((i) => i.name === `${tag}_忍術`)!;

        await window.__setMode(sheet, "edit");
        const radios = [
          ...sheet.element.querySelectorAll<HTMLElement>(
            `.em-skill-row--custom[data-item-id="${item.id}"] input[type=radio]`,
          ),
        ];
        if (radios.length !== 3) throw new Error(`段が3つ出ていない: ${radios.length}`);

        // Lv.1 に落とす
        radios[0]!.click();
        await window.__waitFor(() => window.__item(actor, item.id, "skill").system.level === 1, {
          label: "レベルの書き込み",
        });
        const down = window.__item(actor, item.id, "skill").system.level;

        // 選択中の段をもう一度押すと未修得に戻る（組込技能と同じ操作）
        const again = [
          ...sheet.element.querySelectorAll<HTMLElement>(
            `.em-skill-row--custom[data-item-id="${item.id}"] input[type=radio]`,
          ),
        ];
        again[0]!.click();
        await window.__waitFor(() => window.__item(actor, item.id, "skill").system.level === 0, {
          label: "未修得への戻し",
        });
        const cleared = window.__item(actor, item.id, "skill").system.level;

        // 段の name はアクター側のミラーを指しているが、そこは保存しない枠
        const leaked = JSON.stringify(actor.toObject().system).includes("customSkills");
        await window.__setMode(sheet, "play");

        const ok = down === 1 && cleared === 0 && !leaked;
        return {
          ok,
          detail: ok
            ? "Lv2→1→0（アクターの保存データは汚れない）"
            : `down=${down} cleared=${cleared} leaked=${leaked}`,
        };
      },
      TAG,
    ),
  );

  await check("参照能力値の選択がアイテムに書かれ、目標値が付いてくる", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        const item = actor.itemTypes.skill!.find((i) => i.name === `${tag}_忍術`)!;

        await window.__setMode(sheet, "edit");
        const select = sheet.element.querySelector<HTMLSelectElement>(
          `.em-skill-row--custom[data-item-id="${item.id}"] select[data-skill-characteristic]`,
        );
        if (!select) throw new Error("参照能力値の選択欄が出ていない（2件以上のはず）");

        const before = window.__item(actor, item.id, "skill").system.characteristic;
        const next = [...select.options].map((o) => o.value).find((v) => v !== before)!;

        // 本体のフォームの change を _onChangeForm で拾う経路。actions（クリック）には載らない
        select.value = next;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        await window.__waitFor(
          () => window.__item(actor, item.id, "skill").system.characteristic === next,
          {
            label: "参照能力値の書き込み",
          },
        );

        const entry = actor.system.customSkills[item.id]!;
        const characteristics: Record<string, { value: number }> = actor.system.characteristics;
        const expected = entry.level + characteristics[next]!.value;
        await window.__setMode(sheet, "play");

        const ok = entry.characteristic === next && entry.target === expected;
        return {
          ok,
          detail: ok
            ? `${before} → ${next}（目標値${entry.target}）`
            : `ミラー=${entry.characteristic} 目標値${entry.target} 期待${expected}`,
        };
      },
      TAG,
    ),
  );

  await check("技能名をクリックすると判定が飛び、見出しに区分の印が付く", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        const item = actor.itemTypes.skill!.find((i) => i.name === `${tag}_忍術`)!;
        // 前の検証が未修得（Lv.0）にしている。閲覧モードは未修得の技能を出さないので、
        // 振れる状態に戻したうえで、行が描き直されるまで待つ。
        // update も __setMode も render の完了までは待たない
        await actor.items.get(item.id)!.update({ "system.level": 2 });
        await window.__setMode(sheet, "play");

        const row = () =>
          sheet.element.querySelector<HTMLElement>(
            ".em-skill-row:has(.em-pips__pip) a[data-roll-type=custom-skill]",
          );
        const chip = () =>
          sheet.element.querySelector<HTMLElement>(
            ".em-skill-row:not(:has(.em-pips__pip)) a[data-roll-type=custom-skill]",
          );
        await window.__waitFor(() => row() && chip(), { label: "カスタム技能の2行" });

        const before = game.messages.size;

        // レベルを持つ行（エクストラ）とベースの行の両方から振る
        row()!.click();
        await window.__waitFor(() => game.messages.size === before + 1, { label: "行からの判定" });
        chip()!.click();
        await window.__waitFor(() => game.messages.size === before + 2, {
          label: "ベースの行からの判定",
        });

        const [fromRow, fromChip] = window.__messages().slice(-2);
        const extra = _loc("EMOKLORE.Format.extraSkill", { name: `${tag}_忍術` });
        const base = _loc("EMOKLORE.Format.baseSkill", { name: `${tag}_結界術` });
        const ok = fromRow!.flavor.includes(extra) && fromChip!.flavor.includes(base);
        return {
          ok,
          detail: ok
            ? `${fromRow!.flavor} / ${fromChip!.flavor}`
            : `印が付いていない: ${fromRow!.flavor} / ${fromChip!.flavor}`,
        };
      },
      TAG,
    ),
  );

  await check("効果がカスタム技能の判定に乗る", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const item = actor.itemTypes.skill!.find((i) => i.name === `${tag}_忍術`)!;

        const before = (await actor.buildSkillRoll({ kind: "custom", id: item.id })).roll.dmFormula;
        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          {
            name: `${tag}_忍術+3`,
            changes: [
              {
                key: `system.customSkills.${item.id}.mod.target`,
                mode: CONST.ACTIVE_EFFECT_MODES.ADD,
                value: "3",
              },
            ],
          },
        ]);
        const after = (await actor.buildSkillRoll({ kind: "custom", id: item.id })).roll.dmFormula;
        await effect!.delete();

        const ok = !before.includes("+3") && after.includes("+3");
        return { ok, detail: ok ? `${before} → ${after}` : `変わらない: ${before} → ${after}` };
      },
      TAG,
    ),
  );

  await check("効果の適用先にカスタム技能が並ぶ", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const item = actor.itemTypes.skill!.find((i) => i.name === `${tag}_忍術`)!;
        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          { name: `${tag}_選択肢`, changes: [{ key: "", mode: 2, value: "" }] },
        ]);

        await effect!.sheet.render(true);
        await window.__waitFor(
          () => effect!.sheet.element?.querySelector("select[data-change-key-part=target]"),
          { label: "効果シートの描画" },
        );

        const select = effect!.sheet.element.querySelector("select[data-change-key-part=target]")!;
        const values = [...select.querySelectorAll("option")].map((o) => o.value);
        await effect!.sheet.close();
        await effect!.delete();

        const expected = `customSkills.${item.id}`;
        const ok = values.includes(expected);
        return { ok, detail: ok ? `${expected} が選べる` : `選択肢に無い: ${values.join(", ")}` };
      },
      TAG,
    ),
  );

  await check("参照能力値を絞ると、アイテムとミラーが同じ能力値に倒れる", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const [created] = await actor.createEmbeddedDocuments("Item", [
          {
            name: `${tag}_絞り込み`,
            type: "skill",
            system: {
              category: "normal",
              characteristicOptions: ["physical", "dexterity"],
              characteristic: "physical",
              level: 1,
            },
          },
        ]);
        const id = created!.id;

        // characteristic は physical のまま、選べる能力値だけを絞る
        await actor.items.get(id)!.update({ "system.characteristicOptions": ["dexterity"] });

        const expected = 1 + actor.system.characteristics.dexterity.value;
        const item = window.__item(actor, id, "skill").system.characteristic;
        const mirror = actor.system.customSkills[id]!;
        // 保存データから準備し直すと、所持アイテムの準備より先にミラーが出来る
        // （ワールドを開いた直後と同じ順）
        actor.reset();
        const reloaded = actor.system.customSkills[id]!;
        await actor.items.get(id)!.delete();

        const ok =
          item === "dexterity" &&
          [mirror, reloaded].every(
            (entry) => entry.characteristic === "dexterity" && entry.target === expected,
          );
        return {
          ok,
          detail: ok
            ? `どちらも dexterity（目標値${expected}）`
            : `アイテム=${item} ミラー=${mirror.characteristic}/${mirror.target} 作り直し=${reloaded.characteristic}/${reloaded.target} 期待=dexterity/${expected}`,
        };
      },
      TAG,
    ),
  );

  await check("技能を消すとシートからもミラーからも消える", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        const item = actor.itemTypes.skill!.find((i) => i.name === `${tag}_忍術`)!;
        const id = item.id;

        await window.__setMode(sheet, "edit");
        sheet.element
          .querySelector<HTMLElement>(
            `.em-skill-row--custom[data-item-id="${id}"] [data-action=deleteDoc]`,
          )!
          .click();
        await window.__waitFor(() => !actor.items.get(id), { label: "アイテムの削除" });
        await window.__waitFor(
          () => !sheet.element.querySelector(`.em-skill-row--custom[data-item-id="${id}"]`),
          { label: "行の消失" },
        );

        const inMirror = id in actor.system.customSkills;
        await window.__setMode(sheet, "play");

        return {
          ok: !inMirror,
          detail: !inMirror ? "行・ミラーとも消えた" : "ミラーに残っている",
        };
      },
      TAG,
    ),
  );
};
