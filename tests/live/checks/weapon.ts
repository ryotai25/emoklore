// 武器。シートの描画と、カードの 攻撃 → ダメージ → 適用 の連鎖を見る。
import { TAG } from "../lib/config.ts";
import { assertInPage, type CheckModule, DICE, pinDice } from "../lib/harness.ts";

export const title = "武器";

export const run: CheckModule["run"] = async ({ page, check }) => {
  await check("武器シートが描画される", () =>
    assertInPage(
      page,
      async (tag) => {
        const item = window.__actor(`${tag}_char`, "character").items.getName(`${tag}_刀`)!;
        await item.sheet.render(true);
        await window.__waitFor(() => item.sheet.rendered && item.sheet.element, {
          label: "武器シートの描画",
        });

        const el = item.sheet.element;
        const expected = Object.keys(item.sheet.constructor.PARTS);
        const missing = expected.filter(
          (part) => !el.querySelector(`[data-application-part="${part}"]`),
        );
        const leaked = window.__findUnresolvedKeys(el);

        await item.sheet.close();

        if (missing.length > 0) {
          return { ok: false, detail: `描かれていないパート: ${missing.join(", ")}` };
        }
        if (leaked.length > 0) {
          return { ok: false, detail: `未解決の翻訳キー: ${[...new Set(leaked)].join(", ")}` };
        }
        return { ok: true, detail: `${expected.length}パート（${expected.join(" ")}）` };
      },
      TAG,
    ),
  );

  for (const [label, suffix, expectedFormula] of [
    // 近接は〈ストレングス〉Lv2（fixtures で設定）が式の末尾に乗る
    ["通常技能", "刀", "{n}d3 + 1d6 + 2"],
    // 遠隔には乗らない。末尾の + 2 は武器攻撃力
    ["基本技能", "手榴弾", "{n} + 2"],
  ]) {
    await check(`武器カードが 攻撃→ダメージ と進む（${label}）`, () =>
      assertInPage(
        page,
        async (tag, name, template) => {
          const a = window.__actor(`${tag}_char`, "character");
          const item = a.items.getName(`${tag}_${name}`);
          if (!item) return { ok: false, detail: `${name} が無い` };
          if (!item.isWeapon()) return { ok: false, detail: "isWeapon() が false" };

          const msg = (await item.use())!;
          const id = msg.id!;
          await window.__waitFor(() => game.messages.get(id), { label: "武器カードの作成" });

          // update のたびにモデルは作り直されるので、毎回メッセージから取り直す
          await window.__cardAction(game.messages.get(id), "rollAttack");
          const afterAttack = await window.__waitFor(
            () => {
              const sys = window.__card(id, "weapon").system;
              return sys.successCount === null ? null : sys;
            },
            { soft: true, label: "攻撃判定の成功数" },
          );
          if (!afterAttack) {
            return { ok: false, detail: "攻撃判定のあとも successCount が null" };
          }

          await window.__cardAction(game.messages.get(id), "rollDamage");
          await window.__waitFor(() => window.__card(id, "weapon").system.damageTotal !== null, {
            soft: true,
            label: "ダメージの反映",
          });
          const card = window.__card(id, "weapon").system;
          if (card.damageTotal === null || !card.buttons.canApplyDamage) {
            return {
              ok: false,
              detail: `damageTotal=${card.damageTotal} buttons=${JSON.stringify(card.buttons)}`,
            };
          }

          // 式そのものを見る。〈ストレングス〉加算が近接にだけ乗っているかの配線検証
          const formula = window.__card(id, "weapon").rolls.at(-1)!.formula;
          const expected = template!.replace("{n}", String(afterAttack.successCount));
          if (formula.toLowerCase() !== expected.toLowerCase()) {
            return { ok: false, detail: `式が期待とずれた: ${formula}（期待 ${expected}）` };
          }
          return {
            ok: true,
            detail: `成功数${afterAttack.successCount} → ${formula} = ${card.damageTotal}`,
          };
        },
        TAG,
        suffix,
        expectedFormula,
      ),
    );
  }

  await check("ダメージがトークンのアクターに適用される", () =>
    assertInPage(
      page,
      async (tag) => {
        const world = window.__actor(`${tag}_target`, "character");
        const token = window.__tokenOf(world);
        if (!token) return { ok: false, detail: "ターゲット用トークンがシーンに無い" };

        token.object.setTarget(true, { releaseOthers: true });
        await window.__waitFor(() => window.__user().targets.size > 0, {
          label: "ターゲットの設定",
        });

        const card = window.__lastDamageCard();
        if (!card) return { ok: false, detail: "ダメージ済みのカードが無い" };

        // 非リンクトークンでは token.actor が合成アクターで、ワールドのアクターとは別物。
        // 適用先はこちらでなければならない（ワールド側を減らすと、同じ元データから
        // 置いた雑魚が全員まとめて減る。docs/architecture.md「GMへの委譲」を参照）
        const before = token.actor.system.resources.hp.value;
        const worldBefore = world.system.resources.hp.value;
        const damage = card.system.damageTotal!;

        await window.__cardAction(card, "applyDamage");
        await window.__waitFor(() => token.actor.system.resources.hp.value !== before, {
          soft: true,
          label: "HPの反映",
        });

        const after = token.actor.system.resources.hp.value;
        const worldAfter = world.system.resources.hp.value;

        if (after !== Math.max(0, before - damage)) {
          return {
            ok: false,
            detail: `トークン側のHPが動いていない: ${before} → ${after}（ダメージ${damage}）`,
          };
        }
        if (worldAfter !== worldBefore) {
          return {
            ok: false,
            detail: `ワールドのアクターまで減っている: ${worldBefore} → ${worldAfter}`,
          };
        }
        return {
          ok: true,
          detail: `トークン ${before} → ${after}（ダメージ${damage}）／ワールド ${worldBefore} のまま`,
        };
      },
      TAG,
    ),
  );

  await check("軽減つきの適用で reduction が届く", () =>
    assertInPage(
      page,
      async (tag) => {
        const world = window.__actor(`${tag}_target`, "character");
        const token = window.__tokenOf(world);
        if (!token) return { ok: false, detail: "ターゲット用トークンがシーンに無い" };

        token.object.setTarget(true, { releaseOthers: true });
        await window.__waitFor(() => window.__user().targets.size > 0, {
          label: "ターゲットの設定",
        });

        const card = window.__lastDamageCard();
        if (!card) return { ok: false, detail: "ダメージ済みのカードが無い" };

        // 前のチェックで減っているので、0でのクランプに紛れないよう満タンへ戻す
        await token.actor.update({
          "system.resources.hp.value": token.actor.system.resources.hp.max,
        });

        const before = token.actor.system.resources.hp.value;
        const damage = card.system.damageTotal!;
        const reduction = 2;

        // ダイアログの操作は目視の領分。UIを迂回して、reduction が適用まで届くかだけを見る
        const targets = [...window.__user().targets].map((t) => t.actor);
        await game.system.api.applyDamageAndReport(targets, damage, { reduction });

        const expected = Math.max(0, before - Math.max(0, damage - reduction));
        await window.__waitFor(() => token.actor.system.resources.hp.value === expected, {
          soft: true,
          label: "軽減後のHP反映",
        });

        const after = token.actor.system.resources.hp.value;
        if (after !== expected) {
          return {
            ok: false,
            detail: `HPが期待とずれた: ${before} → ${after}（期待 ${expected}）`,
          };
        }

        // 結果チャットに内訳が出ることも見る
        const applied = window.__messages().at(-1);
        const line = _loc("EMOKLORE.ChatMessage.weapon.AppliedWithReduction", {
          name: token.actor.name,
          before,
          after,
          reduction,
        });
        if (!applied?.content?.includes(line)) {
          return { ok: false, detail: "結果チャットに軽減の内訳が出ていない" };
        }
        return {
          ok: true,
          detail: `ダメージ${damage} - 軽減${reduction} → HP ${before} → ${after}`,
        };
      },
      TAG,
    ),
  );

  // ここから先は必ず外れる出目にする。命中しなかったときの分岐を見るため
  await pinDice(page, DICE.alwaysMiss);

  await check("攻撃が外れたらダメージを振れない", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
        const msg = (await a.items.getName(`${tag}_刀`)!.use())!;
        const id = msg.id!;
        await window.__waitFor(() => game.messages.get(id), { label: "武器カードの作成" });
        await window.__cardAction(game.messages.get(id), "rollAttack");
        await window.__waitFor(() => window.__card(id, "weapon").system.successCount !== null, {
          soft: true,
          label: "攻撃判定の成功数",
        });

        const card = window.__card(id, "weapon").system;
        // 成功数0以下ならダイスの数が決まらないので、式としても成り立たない
        const ok =
          card.successCount !== null && card.successCount < 1 && !card.buttons.canRollDamage;
        return {
          ok,
          detail: ok
            ? `成功数${card.successCount} でダメージボタンが出ない`
            : `成功数${card.successCount} buttons=${JSON.stringify(card.buttons)}`,
        };
      },
      TAG,
    ),
  );

  await pinDice(page, DICE.alwaysHit);

  // base は skill から引き直さないと、フックが技能を差し替えたときに
  // 差し替え前の base と組み合わされる（docs/architecture.md の武器カードのフック）。
  // 通常技能から基本技能へまたぐ差し替えでしか出ないので、境界をまたがせる
  await check("フックが技能を差し替えても基本技能の別が食い違わない", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
        // 刀は martialArt（通常技能）。これを throw（基本技能）に差し替える
        const hookId = Hooks.on(
          "emoklore.preRollAttack",
          (_message: unknown, config: { skill: string }) => {
            config.skill = "throw";
          },
        );

        try {
          const msg = (await a.items.getName(`${tag}_刀`)!.use())!;
          const id = msg.id!;
          await window.__waitFor(() => game.messages.get(id), { label: "武器カードの作成" });

          await window.__cardAction(game.messages.get(id), "rollAttack");
          const card = await window.__waitFor(
            () => {
              const sys = window.__card(id, "weapon").system;
              return sys.successCount === null ? null : sys;
            },
            { soft: true, label: "差し替え後の攻撃判定" },
          );

          if (!card) {
            // 差し替え前の base（false）で基本技能の表を引けず、判定が飛ばなかった
            return { ok: false, detail: "差し替え後に判定が飛ばず successCount が null のまま" };
          }

          const roll = window.__card(id, "weapon").rolls.at(-1)!;
          const expected = a.system.baseSkills.throw.target;
          // em はカスタムDieの修飾子なので、目標値の指定だけを見る
          const [term] = roll.terms;
          const ok =
            term instanceof foundry.dice.terms.DiceTerm &&
            term.faces === 10 &&
            roll.formula.endsWith(`<=${expected}`);
          return {
            ok,
            detail: ok
              ? `〈＊投擲〉の目標値${expected}で振られた（${roll.formula}）`
              : `目標値が基本技能側でない: ${roll.formula}（期待 <=${expected}）`,
          };
        } finally {
          Hooks.off("emoklore.preRollAttack", hookId);
        }
      },
      TAG,
    ),
  );

  await check("攻撃力を空にして保存できる", () =>
    assertInPage(
      page,
      async (tag) => {
        const a = window.__actor(`${tag}_char`, "character");
        const id = a.items.getName(`${tag}_手榴弾`)!.id;
        const power = () => {
          const item = a.items.get(id);
          if (!item?.isWeapon()) throw new Error("武器が無い");
          return item.system.attackPower;
        };
        const before = power();

        await a.items.get(id)!.update({ "system.attackPower": "" });
        const cleared = power();
        await a.items.get(id)!.update({ "system.attackPower": before });

        const ok = before !== "" && cleared === "" && power() === before;
        return { ok, detail: `${before} → ${JSON.stringify(cleared)} → ${power()}` };
      },
      TAG,
    ),
  );
};
