// キャラクターシートの描画。全パートが描け、モードが切り替わり、翻訳が解決しているか。
import type { SkillKey } from "../../../module/config/skills";
import { TAG } from "../lib/config.ts";
import { assertInPage, type CheckModule } from "../lib/harness.ts";

export const title = "キャラクターシート";

export const run: CheckModule["run"] = async ({ page, check }) => {
  await check("全パートが描画される", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
        await a.sheet.render(true);
        await window.__waitFor(
          () => a.sheet.rendered && a.sheet.element?.querySelector("[data-roll-type=base-skill]"),
          { label: "キャラクターシートの描画" },
        );

        // ApplicationV2 はタブに関係なく全パートを描く（非活性は hidden になるだけ）。
        // つまりパートが1つでも欠けていれば、そのテンプレートが描けていない
        const expected = Object.keys(a.sheet.constructor.PARTS);
        const el = a.sheet.element;
        const missing = expected.filter(
          (part) => !el.querySelector(`[data-application-part="${part}"]`),
        );
        return {
          ok: missing.length === 0,
          detail:
            missing.length === 0
              ? `${expected.length}パート（${expected.join(" ")}）`
              : `描かれていないパート: ${missing.join(", ")}`,
        };
      },
      TAG,
    ),
  );

  await check("編集モードに切り替わると全技能が出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_char`, "character").sheet;
        // 組込技能の行だけを数える。閲覧モードは基本技能・カスタム技能も同じ行の形で
        // 並ぶので、判定の引き方（data-roll-type=skill）で絞る。編集モードの行は判定の口を
        // 持たないので行のクラスで数え、カスタム技能（--custom）を除く。除かないと、
        // このチェックより先にカスタム技能を作った検証があるかどうかで結果が変わる
        // （実際 custom-skill.ts が2本作る）
        const playCount = () =>
          sheet.element.querySelectorAll(".em-skill-row a[data-roll-type=skill]").length;
        const editCount = () =>
          sheet.element.querySelectorAll(".em-skill-row--edit:not(.em-skill-row--custom)").length;

        // 閲覧モードは修得済みの技能だけを出す。取得していない技能まで並べると
        // プレイ中に読めなくなるため
        const play = playCount();
        await window.__setMode(sheet, "edit");
        const edit = editCount();
        await window.__setMode(sheet, "play");

        const all = Object.keys(CONFIG.EMOKLORE.skills).length;
        const ok = sheet.isPlayMode && edit === all && play < all;
        return {
          ok,
          detail: ok
            ? `閲覧${play} → 編集${edit}（全${all}）`
            : `閲覧${play} 編集${edit} 全${all} isPlayMode=${sheet.isPlayMode}`,
        };
      },
      TAG,
    ),
  );

  await check("技能ポイントの残りはスクロールしても右上に留まる", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_char`, "character").sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "edit");

        try {
          const tab = sheet.element.querySelector("section.tab.skills")!;
          const cap = () => sheet.element.querySelector(".em-skill-list .em-cap");
          await window.__waitFor(() => cap(), { label: "技能ポイントの表示" });

          // いちばん下まで送る。sticky が効いていなければ、表示はタブの上へ流れて出ていく
          tab.scrollTop = tab.scrollHeight;
          await new Promise<void>((r) => requestAnimationFrame(() => r()));

          const scrolled = tab.scrollTop;
          const view = tab.getBoundingClientRect();
          const rect = cap()!.getBoundingClientRect();
          const pinned = rect.top >= view.top - 1 && rect.bottom <= view.top + 60;
          const right = view.right - rect.right < 40;
          return {
            ok: scrolled > 100 && pinned && right,
            detail: `スクロール${Math.round(scrolled)}px → 上端から${Math.round(rect.top - view.top)}px・右端から${Math.round(view.right - rect.right)}px`,
          };
        } finally {
          await window.__setMode(sheet, "play");
        }
      },
      TAG,
    ),
  );

  await check("モード切替ボタンが切り替え先を表示する", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_char`, "character").sheet;
        if (!sheet.rendered) await sheet.render(true);

        // ボタンは「押したら切り替わる先」を出す。閲覧中は編集へ（ペン）、編集中は閲覧へ（鍵）。
        // ボタンの反映は `_onRender` で走り、`__setMode` が待つ本文の入れ替え
        // （`_replaceHTML`）より一歩あと。切り替え直後に読むと古い顔を掴みうるので、
        // 期待の顔になるまで待ってから記録する
        const face = () => {
          const button = window.__modeToggle(sheet);
          const icon = ["fa-user-lock", "fa-user-pen"].filter((c) => button.classList.contains(c));
          return `${icon.join("+") || "アイコンなし"} ${button.dataset.tooltip}`;
        };
        const switchAndRead = async (mode: string, wanted: string) => {
          await window.__setMode(sheet, mode);
          await window.__waitFor(() => face() === wanted, { soft: true, label: `${mode}の表示` });
          return face();
        };

        const play = await switchAndRead("play", "fa-user-pen EMOKLORE.Sheet.EditMode");
        const edit = await switchAndRead("edit", "fa-user-lock EMOKLORE.Sheet.PlayMode");
        await window.__setMode(sheet, "play");

        const ok =
          play === "fa-user-pen EMOKLORE.Sheet.EditMode" &&
          edit === "fa-user-lock EMOKLORE.Sheet.PlayMode";
        return { ok, detail: `閲覧中: ${play} ／ 編集中: ${edit}` };
      },
      TAG,
    ),
  );

  await check("最小幅まで縮めても組込の技能名が折り返さない", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "play");

        // 下限は「いちばん長い技能名が1行に収まるか」で決まっている。閲覧モードは
        // 修得済みしか出さないので、全技能をLv.1にして最長のものを画面に出す
        const before = Object.fromEntries(
          (Object.keys(CONFIG.EMOKLORE.skills) as SkillKey[]).map((key) => [
            `system.skills.${key}.level`,
            actor.system.skills[key].level,
          ]),
        );
        await actor.update(Object.fromEntries(Object.keys(before).map((path) => [path, 1])));
        const position = { ...sheet.position };

        try {
          await window.__waitFor(
            () =>
              sheet.element.querySelectorAll(".em-skill-row a[data-roll-type=skill]").length ===
              Object.keys(CONFIG.EMOKLORE.skills).length,
            { label: "全技能の描画" },
          );

          // 下限より狭い値を渡すと本体が min-width まで戻す（_updatePosition の clamp）。
          // つまりこれで「CSSが宣言している下限」そのものを測れる
          sheet.setPosition({ width: 100 });
          await new Promise<void>((r) => requestAnimationFrame(() => r()));
          const floor = Math.round(sheet.element.getBoundingClientRect().width);

          // 分野つきは自由記述なのでどの幅でも折り返しうる。守れるのは表に載っている名前まで
          // 基本技能も同じ行の形で並ぶので、一緒に見る（名前は組込技能より短い）
          const wrapped = [...sheet.element.querySelectorAll(".em-skill-row[data-skill]")]
            .map((row) => row.querySelector(".em-skill-row__name"))
            .filter((name) => {
              const line = Number.parseFloat(getComputedStyle(name!).lineHeight) || 20;
              return name!.getBoundingClientRect().height > line * 1.4;
            })
            .map((name) => name!.textContent.trim());

          return {
            ok: wrapped.length === 0,
            detail:
              wrapped.length === 0
                ? `下限${floor}px で全${Object.keys(before).length}件が1行`
                : `下限${floor}px で折り返し: ${wrapped.slice(0, 4).join(" ")}`,
          };
        } finally {
          await actor.update(before);
          sheet.setPosition(position);
        }
      },
      TAG,
    ),
  );

  await check("組み立ての操作は編集モードだけに出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_char`, "character").sheet;
        if (!sheet.rendered) await sheet.render(true);

        // 閲覧モードの行に ＋/鉛筆/ゴミ箱 が残っていると、卓中に押し間違える。
        // 効果の有効/無効トグルだけは卓中の操作なので閲覧にも残す
        const controls = (tab: string) =>
          sheet.element.querySelectorAll(`.tab.${tab} .em-data-table__control`).length;
        const toggles = () =>
          sheet.element.querySelectorAll('.tab.effects [data-action="toggleEffect"]').length;

        await window.__setMode(sheet, "play");
        const play = { items: controls("items"), effects: controls("effects"), toggle: toggles() };
        await window.__setMode(sheet, "edit");
        const edit = { items: controls("items"), effects: controls("effects"), toggle: toggles() };
        await window.__setMode(sheet, "play");

        const ok =
          play.items === 0 &&
          edit.items > 0 &&
          play.effects === play.toggle &&
          edit.effects > play.effects;
        return {
          ok,
          detail: `アイテム 閲覧${play.items}→編集${edit.items} ／ 効果 閲覧${play.effects}(うちトグル${play.toggle})→編集${edit.effects}`,
        };
      },
      TAG,
    ),
  );

  await check("行のドラッグは編集モードだけで始められる", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_char`, "character").sheet;
        if (!sheet.rendered) await sheet.render(true);

        // DragDrop#bind が permissions.dragstart の結果を draggable 属性に書く。
        // 属性そのものを見れば「ドラッグが始まるか」を実際の経路で確かめられる
        const draggable = () => sheet.element.querySelectorAll(".draggable[draggable=true]").length;

        await window.__setMode(sheet, "play");
        const play = draggable();
        await window.__setMode(sheet, "edit");
        const edit = draggable();
        await window.__setMode(sheet, "play");

        return {
          ok: play === 0 && edit > 0,
          detail: `draggable=true 閲覧${play} → 編集${edit}`,
        };
      },
      TAG,
    ),
  );

  await check("行の右クリックで開く・削除のメニューが出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_char`, "character").sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "play");
        // アイテムタブを開いてから押す。**本体は座標の無い合成イベントに対して、見えていない
        // ターゲットのメニューを開かない**（`_setFixedPosition` の `checkVisibility`）ので、
        // 隠れたタブの行を右クリックしても何も出ない
        sheet.changeTab("items", "primary");

        const row = sheet.element.querySelector(".tab.items .em-data-table__row[data-item-id]");
        if (!row) return { ok: false, detail: "アイテムの行が無い" };

        const { left, top } = row.getBoundingClientRect();
        row.dispatchEvent(
          new PointerEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: Math.round(left) + 4,
            clientY: Math.round(top) + 4,
          }),
        );
        const menu = await window.__waitFor(() => document.querySelector("#context-menu"), {
          soft: true,
          label: "右クリックメニュー",
        });
        if (!menu) return { ok: false, detail: "メニューが出ない" };

        const labels = [...menu.querySelectorAll(".context-item")].map((item) =>
          item.textContent.trim(),
        );
        // 閲覧モードでも削除が出る＝モードではなく権限で絞っていることの確認
        const ok = labels.length === 2 && !labels.some((label) => label.includes("EMOKLORE."));
        // 開いている右クリックメニュー。本体の ui の型には出てこない
        const { context } = ui as { context?: foundry.applications.ux.ContextMenu };
        context?.close({ animate: false });
        sheet.changeTab("skills", "primary");

        return { ok, detail: `閲覧モードの項目: ${labels.join(" / ") || "なし"}` };
      },
      TAG,
    ),
  );

  await check("未解決の翻訳キーが表示されていない", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_char`, "character").sheet;
        const leaked = new Map();

        // 閲覧と編集で描くテンプレートが違うので、両方を見ないと片方を見逃す。
        // 実際、分野の placeholder は編集モードにしか出てこない
        for (const [label, mode] of [
          ["閲覧", "play"],
          ["編集", "edit"],
        ] as const) {
          await window.__setMode(sheet, mode);
          for (const key of window.__findUnresolvedKeys(sheet.element)) {
            if (!leaked.has(key)) leaked.set(key, label);
          }
        }
        await window.__setMode(sheet, "play");

        const found = [...leaked].map(([key, mode]) => `${key}（${mode}）`);
        return {
          ok: found.length === 0,
          detail:
            found.length === 0 ? "閲覧・編集とも なし" : `生キー: ${found.slice(0, 5).join(", ")}`,
        };
      },
      TAG,
    ),
  );
};
