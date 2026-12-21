// DLからの共鳴判定・憑依判定の要求。怪異シート → 要求カード → 振る → 共鳴値の上昇と
// ハウリング検知まで。一致度の決め方そのものは単体テストが持つ。
//
// ダイスは出目1固定（クリティカル）なので、共鳴値ぶんのダイスはすべて成功数2になる。
import { TAG } from "../lib/config.ts";
import { assertInPage, type CheckModule, type Message } from "../lib/harness.ts";

export const title = "共鳴判定の要求";

export const run: CheckModule["run"] = async ({ page, check }) => {
  await check("怪異シートから要求カードが出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const kai = window.__actor(`${tag}_kai`, "kai");
        // 感情を複数持つ怪異にする。プリセットが先頭1つに切り詰められないことを見る
        const original = [...kai.system.emotions];
        await kai.update({ "system.emotions": [...original, "fear"] });
        await window.__openSheet(kai.sheet, "play");
        const dlg = await window.__opened("Dialog", () =>
          kai.sheet.element.querySelector<HTMLElement>("[data-action=requestResonance]")!.click(),
        );
        // 怪異のプリセット（強度5・上昇1・自己顕示）が初期値に入っている
        const preset = {
          intensity: window.__input(dlg.element, "intensity").value,
          rise: window.__input(dlg.element, "rise").value,
          emotions: window.__input(dlg.element, "emotions").value,
        };

        const message = await window.__submit(dlg);
        const card = await window.__cardElement(message.id, ".em-resonance-request");
        const leaked = window.__findUnresolvedKeys(card);
        await kai.sheet.close();
        await kai.update({ "system.emotions": original });
        if (!window.__isCard(message, "resonanceRequest")) {
          return { ok: false, detail: `要求カードが出ていない: ${message.type}` };
        }

        const ok =
          preset.intensity === "5" &&
          preset.rise === "1" &&
          preset.emotions === "selfAssertion,fear" &&
          message.system.emotions.size === 2 &&
          message.system.kaiUuid === kai.uuid &&
          leaked.length === 0;

        return {
          ok,
          detail: ok
            ? `強度${preset.intensity} 上昇${preset.rise} ${preset.emotions} 怪異の参照つき`
            : `${JSON.stringify(preset)} kai=${message.system.kaiUuid} 生キー: ${leaked.join(",")}`,
        };
      },
      TAG,
    ),
  );

  await check("カードのボタンで振ると共鳴値が上がる", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        // 共鳴値1・感情なしにして、一致なし＝1ダイス＝成功数2（クリティカル）にする
        await actor.update({
          "system.resources.resonance.value": 1,
          "system.emotions.surface": "",
          "system.emotions.hidden": "",
          "system.emotions.root": "",
        });

        const restore = await window.__actAs(actor);

        const message = window.__messages().findLast((m) => m.type === "resonanceRequest")!;
        const card = await window.__cardElement(message.id, ".em-resonance-request");

        const outcome = await window.__rollResonance(card);
        await restore();
        if (!window.__isCard(outcome, "resonanceOutcome")) {
          return { ok: false, detail: `あと始末カードが出ていない: ${outcome.type}` };
        }

        const ok =
          outcome.system.rise === 1 &&
          outcome.system.before === 1 &&
          outcome.system.after === 2 &&
          actor.system.resources.resonance.value === 2;

        return {
          ok,
          detail: `Lv.${outcome.system.before}→${outcome.system.after}（+${outcome.system.rise}） 成功数${outcome.system.successCount}`,
        };
      },
      TAG,
    ),
  );

  await check("トリプル以上でハウリング発生が出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        // 共鳴値2なら2ダイス＝成功数4でトリプル以上。上昇値はダイス式で受ける
        await actor.update({ "system.resources.resonance.value": 2 });
        const restore = await window.__actAs(actor);

        const { card } = await window.__requestResonance(
          () =>
            document.querySelector<HTMLElement>("#chat-controls .em-request-resonance")!.click(),
          { intensity: "9", rise: "1d3" },
        );

        const outcome = await window.__rollResonance(card);
        const shown = document.querySelector(
          `[data-message-id="${outcome.id}"] .em-resonance-outcome__notice`,
        );
        await restore();
        if (!window.__isCard(outcome, "resonanceOutcome")) {
          return { ok: false, detail: `あと始末カードが出ていない: ${outcome.type}` };
        }

        const ok =
          outcome.system.successCount >= 3 && outcome.system.howling === true && Boolean(shown);
        return {
          ok,
          detail: `成功数${outcome.system.successCount} ハウリング=${outcome.system.howling} 上昇+${outcome.system.rise}（1d3）`,
        };
      },
      TAG,
    ),
  );

  await check("憑依判定は成否によらず+1でハウリングが出ない", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        const resonance = actor.system.resources.resonance.value;
        const restore = await window.__actAs(actor);

        // 憑依判定では上昇値が読まれないはず
        const { card } = await window.__requestResonance(
          () =>
            document.querySelector<HTMLElement>("#chat-controls .em-request-resonance")!.click(),
          { intensity: "9", rise: "3", possessionMode: true },
        );
        const heading = card.querySelector(".em-resonance-request__head")!.textContent.trim();

        const outcome = await window.__rollResonance(card);
        const mentality = actor.system.characteristics.mentality.value;
        await restore();
        if (!window.__isCard(outcome, "resonanceOutcome")) {
          return { ok: false, detail: `あと始末カードが出ていない: ${outcome.type}` };
        }

        const ok =
          heading === _loc("EMOKLORE.ChatMessage.resonanceRequest.PossessionTitle") &&
          outcome.system.rise === 1 &&
          outcome.system.after === resonance + 1 &&
          outcome.system.howling === false &&
          outcome.system.possessionReached === outcome.system.successCount >= mentality;

        return {
          ok,
          detail: `${heading} +${outcome.system.rise} ハウリング=${outcome.system.howling} 【精神】${mentality}に対し成功数${outcome.system.successCount}→到達=${outcome.system.possessionReached}`,
        };
      },
      TAG,
    ),
  );

  await check("共鳴判定を秘匿するとあと始末カードも秘匿される", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_char`, "character");
        await actor.update({ "system.resources.resonance.value": 1 });

        const restore = await window.__actAs(actor);
        await game.settings.set("core", "messageMode", "gm");
        try {
          const request = window.__messages().findLast((m) => m.type === "resonanceRequest")!;
          const card = await window.__cardElement(request.id, ".em-resonance-request");

          await window.__rollResonance(card);

          // 判定とあと始末の2件。片方だけ秘匿されると〈∞共鳴〉が動いたことが漏れる
          const posted = window.__messages().slice(-2);
          const gmIds = window.__gmIds();
          const hidden = (m: Message) =>
            gmIds.length > 0 && gmIds.every((id) => m.whisper.includes(id));

          const outcome = posted.at(-1)!;
          if (outcome.type !== "resonanceOutcome") {
            return { ok: false, detail: `あと始末カードが出ていない: ${outcome.type}` };
          }
          return {
            ok: posted.every(hidden),
            detail: `判定=${hidden(posted[0]!) ? "秘匿" : "公開"} あと始末=${hidden(outcome) ? "秘匿" : "公開"}`,
          };
        } finally {
          await game.settings.set("core", "messageMode", "public");
          await restore();
        }
      },
      TAG,
    ),
  );
};
