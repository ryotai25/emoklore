// DLからの判定要求。チャット欄のボタン → ダイアログ → カード → 押した人のアクターで振る、
// までを実際の経路で通す。検証はGamemasterで入るのでPL側の権限の挙動は見ない。
import { TAG } from "../lib/config.ts";
import { assertInPage, type CheckModule } from "../lib/harness.ts";

export const title = "判定要求";

export const run: CheckModule["run"] = async ({ page, check }) => {
  await check("チャット欄にDL用の要求ボタンが1つだけ出る", () =>
    assertInPage(page, async () => {
      const found = await window.__waitFor(
        () => document.querySelectorAll("#chat-controls .em-request-skill"),
        { label: "要求ボタン" },
      );
      return {
        ok: found.length === 1,
        detail: found.length === 1 ? "1つだけ出ている" : `${found.length}個`,
      };
    }),
  );

  await check("要求を出すとベース技能が併記されたカードになる", () =>
    assertInPage(page, async () => {
      const dlg = await window.__opened("Dialog", () =>
        document.querySelector<HTMLElement>("#chat-controls .em-request-skill")!.click(),
      );

      // 〈検索〉だけを選ぶ。ベース技能の併記は既定でオンなので〈＊調査〉が足される
      dlg.element.querySelector<HTMLOptionElement>('option[value="skill:search"]')!.selected = true;
      dlg.element.querySelector<HTMLInputElement>('[name="requiredSuccess"]')!.value = "2";
      dlg.element.querySelector<HTMLInputElement>('[name="bonus"]')!.value = "2";

      const message = await window.__submit(dlg);
      const card = await window.__cardElement(message.id, ".em-skill-request");

      const labels = [...card.querySelectorAll("[data-action=rollRequested]")].map((b) =>
        b.textContent.trim(),
      );
      const leaked = window.__findUnresolvedKeys(card);
      if (!window.__isCard(message, "skillRequest")) {
        return { ok: false, detail: `要求カードが出ていない: ${message.type}` };
      }
      const requirement = _loc("EMOKLORE.RollOptions.AtLeast", {
        result: _loc("EMOKLORE.Result.double"),
      });
      const markedBase = _loc("EMOKLORE.Format.baseSkill", {
        name: CONFIG.EMOKLORE.baseSkills.investigation.label,
      });
      const ok =
        message.system.skills.length === 2 &&
        message.system.skills[1]!.key === "investigation" &&
        labels[1]!.includes(markedBase) &&
        card.textContent.includes(requirement) &&
        leaked.length === 0;

      return {
        ok,
        detail: ok
          ? `${labels.join(" / ")} 条件つき 未解決キーなし`
          : `${labels.join(" / ")} 条件=${card.querySelector(".em-terms")!.textContent.replace(/\s+/g, " ").trim()} 生キー: ${leaked.join(", ")}`,
      };
    }),
  );

  await check("カードのボタンが押した人のアクターで振る", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const message = window.__messages().findLast((m) => m.type === "skillRequest")!;
        const card = document.querySelector(`[data-message-id="${message.id}"] .em-skill-request`)!;

        // トークンを選ばずに、担当キャラクターだけで決まることを見る
        const restore = await window.__actAs(actor);
        const acting = window.__user().character?.name;
        const stillControlled = window.__controlled().map((t) => t.actor?.name);

        const before = game.messages.size;
        card.querySelector<HTMLElement>("[data-action=rollRequested]")!.click();
        await window.__waitFor(() => game.messages.size > before, { label: "判定のメッセージ" });

        const rolled = window.__messages().at(-1)!;
        const roll = window.__roll(rolled);
        await restore();

        const level = actor.system.skills.search.level;
        const ok =
          rolled.speaker.actor === actor.id &&
          roll.dmFormula.startsWith(`(${level}+2)DM≦`) &&
          roll.requiredSuccess === 2;

        return {
          ok,
          detail: `${roll.dmFormula} 要求${roll.requiredSuccess} 発言者=${rolled.speaker.alias}（担当=${acting} 選択[${stillControlled.join(",")}]）`,
        };
      },
      TAG,
    ),
  );

  await check("振るアクターが決まらなければ通知して振らない", () =>
    assertInPage(page, async () => {
      const message = window.__messages().findLast((m) => m.type === "skillRequest")!;
      const card = document.querySelector(`[data-message-id="${message.id}"] .em-skill-request`)!;

      // 担当キャラクターを外し、選択も解く。DLは所有アクターへ落とさないので決まらない
      const restore = await window.__actAs(null);

      const noteFrom = window.__notes.length;
      const before = game.messages.size;
      card.querySelector<HTMLElement>("[data-action=rollRequested]")!.click();

      // 「振らないこと」の確認なので、増えるのを待って時間切れになるのが正常
      const rolled =
        (await window.__waitFor(
          () => (game.messages.size > before ? game.messages.size - before : null),
          { soft: true, timeout: 1000, label: "判定のメッセージ" },
        )) ?? 0;
      const notes = window.__expectNotesSince(noteFrom);
      await restore();

      const ok = rolled === 0 && notes.some((n) => n.type === "warning");
      return {
        ok,
        detail: ok ? "0件・通知あり" : `${rolled}件 通知[${notes.map((n) => n.type).join(",")}]`,
      };
    }),
  );
};
