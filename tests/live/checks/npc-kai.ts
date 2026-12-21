// 人間NPC（npc）と怪異（kai）の作成・シート描画・判定・攻撃・初速・装甲。
// 静的チェックでは通らない、種別ごとのランタイムの形を見る。
import type { KaiAttackCardModel } from "../../../module/data/messages/kai-attack-card";
import type { WeaponCardModel } from "../../../module/data/messages/weapon-card";
import { TAG } from "../lib/config.ts";
import {
  type ActorOf,
  assertInPage,
  type CardOf,
  type CheckModule,
  DICE,
  pinDice,
} from "../lib/harness.ts";

export const title = "NPC・怪異";

export const run: CheckModule["run"] = async ({ page, check }) => {
  await check("npc・kai が作成でき、種別ごとの形を持つ", () =>
    assertInPage(
      page,
      (tag) => {
        const npc = window.__actor(`${tag}_npc`, "npc");
        const kai = window.__actor(`${tag}_kai`, "kai");
        // 人間NPCは共鳴者と同じ能力値・技能・HP/MPを持ち、邪気は持たない
        const npcOk =
          npc?.type === "npc" &&
          !!npc.system.resources.hp &&
          !!npc.system.skills?.search &&
          !("wickedness" in npc.system);
        // 怪異は攻撃リスト・装甲・固定初速・共鳴感情（Set）を持つ
        const kaiOk =
          kai?.type === "kai" &&
          kai.system.attacks.length === 3 &&
          kai.system.resources.armor === 5 &&
          kai.system.initiative === 6 &&
          kai.system.emotions.has("selfAssertion");
        return {
          ok: !!(npcOk && kaiOk),
          detail: `npc=${npc?.type}(技能あり,邪気なし) kai=${kai?.type} 攻撃${kai?.system.attacks.length} 装甲${kai?.system.resources.armor} 初速${kai?.system.initiative}`,
        };
      },
      TAG,
    ),
  );

  await check("npcシートが描画され、未解決キーが無い", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_npc`, "npc").sheet;
        await sheet.render(true);
        await window.__waitFor(
          () => sheet.rendered && sheet.element?.querySelector("[data-roll-type=skill]"),
          { label: "npcシートの描画" },
        );

        const leaked = new Set();
        for (const mode of ["play", "edit"]) {
          await window.__setMode(sheet, mode);
          for (const key of window.__findUnresolvedKeys(sheet.element)) leaked.add(key);
        }
        await window.__setMode(sheet, "play");

        return {
          ok: leaked.size === 0,
          detail:
            leaked.size === 0
              ? "閲覧・編集とも なし"
              : `生キー: ${[...leaked].slice(0, 5).join(", ")}`,
        };
      },
      TAG,
    ),
  );

  await check("npcが共鳴者と同じ計算で技能判定を組み立てる", () =>
    assertInPage(
      page,
      async (tag) => {
        const npc = window.__actor(`${tag}_npc`, "npc");
        // 能力値＋技能から派生した目標値がそのまま判定式に乗る（getSkillRollContext を共有）
        const { roll } = await npc.buildSkillRoll({ kind: "skill", key: "search" });
        const target = npc.system.skills.search.target;
        const expected = `2DM≦${target}`;
        return {
          ok: roll.dmFormula === expected && Number.isInteger(target),
          detail: `${roll.dmFormula}（目標値=派生${target}）`,
        };
      },
      TAG,
    ),
  );

  await check("kaiシートが描画され、未解決キーが無い", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_kai`, "kai").sheet;
        await sheet.render(true);
        await window.__waitFor(
          () => sheet.rendered && sheet.element?.querySelector(".em-actor-header"),
          { label: "kaiシートの描画" },
        );

        const leaked = new Set();
        for (const mode of ["play", "edit"]) {
          await window.__setMode(sheet, mode);
          for (const key of window.__findUnresolvedKeys(sheet.element)) leaked.add(key);
        }

        // 攻撃欄のラベルはスキーマ（FIELDS.attacks.element.*）から引く。
        // 道を間違えると生キーではなく空文字になり、未解決キーの検査では見つからない
        await window.__setMode(sheet, "edit");
        const labels = [...sheet.element.querySelectorAll(".em-kai__attack-fields label")].map(
          (label) => label.firstChild?.textContent?.trim() ?? "",
        );
        const namePlaceholder =
          sheet.element.querySelector<HTMLInputElement>(".em-kai__attack-name-input")
            ?.placeholder ?? "";
        const blank = labels.filter((label) => label === "").length;
        await window.__setMode(sheet, "play");

        // 攻撃1件につきラベルが6つ。件数は検証データ側の都合なので割り切れることだけ見る
        const ok =
          leaked.size === 0 &&
          labels.length > 0 &&
          labels.length % 6 === 0 &&
          blank === 0 &&
          namePlaceholder !== "";
        return {
          ok,
          detail: ok
            ? `閲覧・編集とも なし／攻撃欄=${labels.join("・")}（名前=${namePlaceholder}）`
            : `生キー: ${[...leaked].slice(0, 5).join(", ") || "なし"} 攻撃欄のラベル${labels.length}件（空${blank}）名前=${namePlaceholder || "空"}`,
        };
      },
      TAG,
    ),
  );

  await check("怪異の攻撃カードが 判定→ダメージ と進む（D4の自由式）", () =>
    assertInPage(
      page,
      async (tag) => {
        const kai = window.__actor(`${tag}_kai`, "kai");
        const msg = (await kai.useKaiAttack(0))!;
        const id = msg.id!;
        await window.__waitFor(() => game.messages.get(id), { label: "怪異の攻撃カードの作成" });

        // 出した時点では何も振っていない。押す前に判定のボタンだけが出ている
        const fresh = window.__card(id, "kaiAttack").system;
        if (fresh.successCount !== null || fresh.damageTotal !== null) {
          return { ok: false, detail: "カードを出しただけで振られている" };
        }
        if (!fresh.buttons.canRollAttack || fresh.buttons.canRollDamage) {
          return { ok: false, detail: `押す前のボタン: ${JSON.stringify(fresh.buttons)}` };
        }

        // update のたびにモデルは作り直されるので、毎回メッセージから取り直す
        await window.__cardAction(game.messages.get(id), "rollAttack");
        const afterAttack = await window.__waitFor(
          () => {
            const sys = window.__card(id, "kaiAttack").system;
            return sys.successCount === null ? null : sys;
          },
          { soft: true, label: "判定の成功数" },
        );
        if (!afterAttack) return { ok: false, detail: "判定のあとも successCount が null" };

        await window.__cardAction(game.messages.get(id), "rollDamage");
        await window.__waitFor(() => window.__card(id, "kaiAttack").system.damageTotal !== null, {
          soft: true,
          label: "ダメージの反映",
        });

        const card = window.__card(id, "kaiAttack");
        // alwaysHit（出目1）なので各D4=1。ダメージ式 @successd4+3 は成功数個のD4＋3になり、
        // damageTotal === 成功数 + 3 が成り立てば @success の差し替えと D4 の評価が効いている
        const ok =
          card.type === "kaiAttack" &&
          afterAttack.successCount! > 0 &&
          card.system.damageTotal === afterAttack.successCount! + 3 &&
          card.rolls.length === 2 &&
          card.system.buttons.canApplyDamage;
        return {
          ok,
          detail: `成功数${afterAttack.successCount} ダメージ${card.system.damageTotal}（成功数D4+3, D4=1） 判定+ダメージ${card.rolls.length}本`,
        };
      },
      TAG,
    ),
  );

  await check("判定なしの攻撃は固定成功数で出て、ダメージだけ振れる", () =>
    assertInPage(
      page,
      async (tag) => {
        const kai = window.__actor(`${tag}_kai`, "kai");
        const msg = (await kai.useKaiAttack(1))!;
        const id = msg.id!;
        await window.__waitFor(() => game.messages.get(id), { label: "怪異の攻撃カードの作成" });

        // judgeless は振るものが無いので、固定成功数3が最初から入って出る
        const fresh = window.__card(id, "kaiAttack").system;
        if (fresh.successCount !== 3 || fresh.buttons.canRollAttack) {
          return {
            ok: false,
            detail: `成功数${fresh.successCount} ボタン${JSON.stringify(fresh.buttons)}`,
          };
        }

        await window.__cardAction(game.messages.get(id), "rollDamage");
        await window.__waitFor(() => window.__card(id, "kaiAttack").system.damageTotal !== null, {
          soft: true,
          label: "ダメージの反映",
        });

        const card = window.__card(id, "kaiAttack");
        // ダメージ "1" の1本だけが載る。判定を振っていないので rolls[0] はダメージで、
        // 位置で解釈すると判定として読まれる。描いた見出しと、番号を決める getter の両方を見る
        const headings = [
          ...new Set([...card.content.matchAll(/roll-label">\s*([^<]+?)\s*</g)].map((m) => m[1])),
        ];
        const ok =
          card.system.damageTotal === 1 &&
          card.rolls.length === 1 &&
          headings.length === 1 &&
          headings[0] === game.i18n.localize("EMOKLORE.ChatMessage.kaiAttack.Damage") &&
          card.system.attackRoll === undefined;
        return {
          ok,
          detail: `成功数${card.system.successCount}(固定) ダメージ${card.system.damageTotal} ロール${card.rolls.length}本 見出し=${headings.join("・") || "なし"} 判定ロール=${card.system.attackRoll === undefined ? "なし" : "あり"}`,
        };
      },
      TAG,
    ),
  );

  await check("ダメージ式が空の攻撃はダメージのボタンが出ない", () =>
    assertInPage(
      page,
      async (tag) => {
        const kai = window.__actor(`${tag}_kai`, "kai");
        const msg = (await kai.useKaiAttack(2))!;
        const id = msg.id!;
        await window.__waitFor(() => game.messages.get(id), { label: "怪異の攻撃カードの作成" });

        await window.__cardAction(game.messages.get(id), "rollAttack");
        await window.__waitFor(() => window.__card(id, "kaiAttack").system.successCount !== null, {
          soft: true,
          label: "判定の成功数",
        });

        const card = window.__card(id, "kaiAttack");
        const ok = card.system.successCount! > 0 && !card.system.buttons.canRollDamage;
        return {
          ok,
          detail: `成功数${card.system.successCount} ボタン${JSON.stringify(card.system.buttons)}`,
        };
      },
      TAG,
    ),
  );

  // 外れる出目に固定して「命中しなければダメージを振れない」を見る。触った設定は必ず戻す
  await pinDice(page, DICE.alwaysMiss);
  await check("命中しなければダメージを振れない", () =>
    assertInPage(
      page,
      async (tag) => {
        const kai = window.__actor(`${tag}_kai`, "kai");
        const msg = (await kai.useKaiAttack(0))!;
        const id = msg.id!;
        await window.__waitFor(() => game.messages.get(id), { label: "怪異の攻撃カードの作成" });

        await window.__cardAction(game.messages.get(id), "rollAttack");
        await window.__waitFor(() => window.__card(id, "kaiAttack").system.successCount !== null, {
          soft: true,
          label: "判定の成功数",
        });

        const card = window.__card(id, "kaiAttack");
        const ok = card.system.successCount! <= 0 && !card.system.buttons.canRollDamage;
        return {
          ok,
          detail: `成功数${card.system.successCount} ボタン${JSON.stringify(card.system.buttons)}`,
        };
      },
      TAG,
    ),
  );
  await pinDice(page, DICE.alwaysHit);

  await check("所有していない人には判定のボタンが出ず、結果だけが見える", () =>
    assertInPage(
      page,
      async (tag) => {
        const kai = window.__actor(`${tag}_kai`, "kai");
        // ボタン列だけを見る。ロールの描画には本体の expandRoll が入っていて、
        // あれはカードのボタンではないので数に含めない
        const actionsOf = (html: HTMLElement) =>
          [...html.querySelectorAll<HTMLElement>(".em-kai-attack-card__buttons [data-action]")]
            .map((el) => el.dataset.action)
            .join(",");

        // 保存された content は作成者が描いた1本で、全員に同じものが届く。
        // 落とすのは addListeners の側なので、同じ content を2通りに描いて比べる
        const render = (card: CardOf<"kaiAttack">, asOwner: boolean) => {
          const el = document.createElement("div");
          el.innerHTML = card.content;
          // 検証はDL（常にOWNER）で走るので、所有していない状態を作って通す
          if (!asOwner) Object.defineProperty(card, "isOwner", { get: () => false });
          card.system.addListeners(el);
          if (!asOwner) Reflect.deleteProperty(card, "isOwner");
          return el;
        };

        // まだ振っていないカード。〔判定〕を持つのはこの段だけ
        const freshMsg = (await kai.useKaiAttack(0))!;
        await window.__waitFor(() => game.messages.get(freshMsg.id!), { label: "カードの作成" });
        const fresh = window.__card(freshMsg.id, "kaiAttack");
        const freshOwner = actionsOf(render(fresh, true));
        const freshOther = render(fresh, false);

        // 振り終わったカード。適用は権限が足りなければGMへ委譲するので落とさない
        const doneMsg = (await kai.useKaiAttack(0))!;
        const id = doneMsg.id!;
        await window.__waitFor(() => game.messages.get(id), { label: "カードの作成" });
        await window.__cardAction(game.messages.get(id), "rollAttack");
        await window.__waitFor(() => window.__card(id, "kaiAttack").system.successCount !== null, {
          soft: true,
          label: "判定の成功数",
        });
        await window.__cardAction(game.messages.get(id), "rollDamage");
        await window.__waitFor(() => window.__card(id, "kaiAttack").system.damageTotal !== null, {
          soft: true,
          label: "ダメージの反映",
        });
        const done = window.__card(id, "kaiAttack");
        const doneOther = actionsOf(render(done, false));

        const ok =
          freshOwner === "rollAttack" &&
          actionsOf(freshOther) === "" &&
          // 空になったボタンの行ごと畳む
          freshOther.querySelector(".em-kai-attack-card__buttons") === null &&
          // 攻撃の内容は残る
          freshOther.textContent.includes("2DM≦7") &&
          doneOther === "applyDamage,applyDamageWithReduction" &&
          done.system.damageTotal !== null;
        return {
          ok,
          detail: `振る前 所有者=${freshOwner || "なし"} 他=${actionsOf(freshOther) || "なし"} ／ 振ったあと 他=${doneOther || "なし"}`,
        };
      },
      TAG,
    ),
  );

  await check("怪異カードにも武器カードと同じ適用ボタンが配線されている", () =>
    assertInPage(page, () => {
      const kai = CONFIG.ChatMessage.dataModels.kaiAttack as typeof KaiAttackCardModel;
      const weapon = CONFIG.ChatMessage.dataModels.weapon as typeof WeaponCardModel;
      // 適用の2つは実体を共有する。名前だけ揃えて別物を指していないことを見る。
      // ハンドラの引数の型は種別ごとに違うので、比べる側は型を落として受ける
      const weaponActions: Record<string, unknown> = weapon.ACTIONS;
      const shared = ["applyDamage", "applyDamageWithReduction"].filter(
        (name) => kai.ACTIONS[name] && kai.ACTIONS[name] === weaponActions[name],
      );
      const own = ["rollAttack", "rollDamage"].filter((name) => !!kai.ACTIONS[name]);
      return {
        ok: shared.length === 2 && own.length === 2,
        detail: `共有=${shared.join(",") || "なし"} 固有=${own.join(",") || "なし"}`,
      };
    }),
  );

  await check("怪異の固定イニシアチブが既定基準（@initiative）で解決する", () =>
    assertInPage(
      page,
      async (tag) => {
        const kai = window.__actor(`${tag}_kai`, "kai");
        const roll = new foundry.dice.Roll("@initiative", kai.getRollData());
        await roll.evaluate();
        return { ok: roll.total === 6, detail: `@initiative → ${roll.total}` };
      },
      TAG,
    ),
  );

  await check("怪異の装甲がダメージを軽減する", () =>
    assertInPage(
      page,
      async (tag) => {
        const kai = window.__actor(`${tag}_kai`, "kai");
        const before = kai.system.resources.hp.value;
        const change = (await kai.applyDamage(10))!;
        // 10 - 装甲5 = 5 だけ減る
        const ok = change.before === before && change.after === before - 5;
        return { ok, detail: `HP ${change.before} → ${change.after}（10 - 装甲5）` };
      },
      TAG,
    ),
  );

  await check("怪異1体への「軽減して適用」では、防御判定を理由つきで押せなくする", () =>
    assertInPage(
      page,
      async (tag) => {
        const kai = window.__actor(`${tag}_kai`, "kai");
        const target = window.__actor(`${tag}_target`, "character");
        const scene = game.scenes.active!;
        const [created] = await scene.createEmbeddedDocuments("Token", [
          { name: kai.name, actorId: kai.id, x: 300, y: 300 },
        ]);
        const card = window.__lastDamageCard();
        if (!created || !card) return { ok: false, detail: "トークンかダメージ済みのカードが無い" };

        // 1体だけをターゲットにして開き、防御判定を押したときの様子を集めて閉じる
        const probe = async (actor: ActorOf<"kai"> | ActorOf<"character">) => {
          const token = window.__tokenOf(actor)!;
          await window.__waitFor(() => token.object, { label: "トークンの配置" });
          token.object.setTarget(true, { releaseOthers: true });
          await window.__waitFor(() => window.__user().targets.size === 1, {
            label: "ターゲットの設定",
          });

          const done = window.__cardAction(card, "applyDamageWithReduction");
          const dialog = await window.__waitFor(
            () =>
              [...foundry.applications.instances.values()].find(
                (x) => x.rendered && x.element.querySelector("[data-action=rollDefense]"),
              ),
            { label: "軽減のダイアログ" },
          );
          const button = dialog.element.querySelector<HTMLElement>("[data-action=rollDefense]")!;
          const enabled = !button.matches(":disabled");
          const hints = [...dialog.element.querySelectorAll("fieldset .hint")].map((hint) =>
            hint.textContent.trim(),
          );

          const errors = window.__errs.length;
          const messages = game.messages.size;
          button.click();
          // 押せないときは「何も起きないこと」を見るので、条件では待てない
          if (enabled) {
            await window.__waitFor(
              () => game.messages.size > messages || window.__errs.length > errors,
              { soft: true, label: "防御判定" },
            );
          } else {
            await new Promise((r) => setTimeout(r, 300));
          }
          const rolled = game.messages.size > messages;
          const error = window.__errs[errors];

          await dialog.close();
          await done;
          return { enabled, hints, rolled, error };
        };

        try {
          const onKai = await probe(kai);
          const onCharacter = await probe(target);

          const reason = game.i18n.localize("EMOKLORE.ApplyDamage.NoSkillRollHint");
          const noArmor = game.i18n.localize("EMOKLORE.ApplyDamage.ArmorNone");
          const ok =
            !onKai.enabled &&
            !onKai.rolled &&
            onKai.error === undefined &&
            onKai.hints[0] === reason &&
            onKai.hints[1] === noArmor &&
            onCharacter.enabled &&
            onCharacter.rolled &&
            onCharacter.error === undefined;
          return {
            ok,
            detail: `怪異: 押せる=${onKai.enabled} 例外=${onKai.error ?? "なし"} 説明=${onKai.hints.join(" / ")} ／ 共鳴者: 押せる=${onCharacter.enabled} 判定=${onCharacter.rolled}`,
          };
        } finally {
          await scene.deleteEmbeddedDocuments("Token", [created.id!]);
        }
      },
      TAG,
    ),
  );

  await check("怪異シートに共鳴感情の表示と共鳴要求ボタンが出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_kai`, "kai").sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "play");
        const el = sheet.element;
        const hasButton = !!el.querySelector("[data-action=requestResonance]");
        const emotionsText = el.querySelector(".em-kai__emotions")?.textContent.trim() ?? "";
        // 感情が翻訳済みで出ている（生キーでも空でもない）
        const emotionShown = emotionsText.length > 0 && !emotionsText.includes("EMOKLORE.");
        return {
          ok: hasButton && emotionShown,
          detail: `要求ボタン=${hasButton} 感情表示=${emotionShown ? emotionsText : "なし"}`,
        };
      },
      TAG,
    ),
  );

  await check("npcのプレイ画面は未修得（Lv.0）技能を隠す", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_npc`, "npc").sheet;
        if (!sheet.rendered) await sheet.render(true);
        // 組込技能の行だけを数える（共鳴者と同じ行partial）。閲覧モードは基本技能も
        // 同じ行の形で並ぶので判定の引き方で絞り、編集モードの行はロールの口を
        // 持たないので行のクラスで数える
        await window.__setMode(sheet, "play");
        const play = sheet.element.querySelectorAll(".em-skill-row a[data-roll-type=skill]").length;
        await window.__setMode(sheet, "edit");
        const edit = sheet.element.querySelectorAll(".em-skill-row--edit[data-skill]").length;
        await window.__setMode(sheet, "play");
        const all = Object.keys(CONFIG.EMOKLORE.skills).length;
        // フィクスチャは search だけ Lv.2。プレイは修得済みのみ、編集は全技能
        const ok = edit === all && play > 0 && play < edit;
        return { ok, detail: `閲覧${play} → 編集${edit}（全${all}）` };
      },
      TAG,
    ),
  );

  await check("npcシートが3タブを持ち、切り替えで表示が移る", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_npc`, "npc").sheet;
        if (!sheet.rendered) await sheet.render(true);

        const tabs = [...sheet.element.querySelectorAll<HTMLElement>("nav.tabs [data-tab]")].map(
          (el) => el.dataset.tab,
        );
        const active = () =>
          sheet.element.querySelector<HTMLElement>("section.tab.active")?.dataset.tab;
        const initial = active();
        sheet.changeTab("items", "primary");
        const afterChange = active();
        sheet.changeTab("skills", "primary");

        const ok =
          tabs.join(",") === "skills,items,effects" &&
          initial === "skills" &&
          afterChange === "items";
        return { ok, detail: `タブ=${tabs.join("/")} 初期=${initial} 切替→${afterChange}` };
      },
      TAG,
    ),
  );

  await check("npcのアイテムタブで防具を装備すると装甲に乗る", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_npc`, "npc");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        // 装備は卓中の操作なので、閲覧モードのまま通す
        await window.__setMode(sheet, "play");
        sheet.changeTab("items", "primary");

        const armor = actor.itemTypes.armor![0]!;
        const row = () =>
          sheet.element.querySelector(`.em-data-table__row[data-item-id="${armor.id}"]`);
        const toggle = () => row()?.querySelector<HTMLInputElement>("[data-action=toggleEquipped]");
        if (!toggle()) {
          sheet.changeTab("skills", "primary");
          return { ok: false, detail: "防具の行か装備トグルが無い" };
        }

        const before = actor.system.armor;
        toggle()!.click();
        await window.__waitFor(() => actor.system.armor === before + 1, {
          soft: true,
          label: "装甲への反映",
        });
        const armored = actor.system.armor;

        // アイテムの更新で行が描き直されるので、新しいチェックボックスを待ってから戻す
        await window.__waitFor(() => toggle()?.checked === true, {
          soft: true,
          label: "トグルの再描画",
        });
        toggle()!.click();
        await window.__waitFor(() => actor.system.armor === before, {
          soft: true,
          label: "装備解除の反映",
        });
        sheet.changeTab("skills", "primary");

        const ok = armored === before + 1 && actor.system.armor === before;
        return {
          ok,
          detail: `装甲 ${before} → ${armored} → ${actor.system.armor}（防御1の防具を着脱）`,
        };
      },
      TAG,
    ),
  );

  await check("npcの効果タブが編集で3区分を描き、閲覧モードでも有効/無効を切り替えられる", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_npc`, "npc");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        // 区分の帯は、編集モードでは3つとも出す（作成の ＋ を置く場所）。閲覧モードでは
        // 中身のある区分だけを出すので、空の帯が残っていないことを見る
        const sectionEls = () => [
          ...sheet.element.querySelectorAll<HTMLElement>("section.tab.effects [data-effect-type]"),
        ];
        await window.__setMode(sheet, "edit");
        sheet.changeTab("effects", "primary");
        const sections = sectionEls().map((el) => el.dataset.effectType);
        await window.__setMode(sheet, "play");
        sheet.changeTab("effects", "primary");
        const emptyInPlay = sectionEls().filter(
          (el) => !el.querySelector(".em-data-table__row"),
        ).length;

        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          { name: `${tag}_npc効果`, img: "icons/svg/aura.svg" },
        ]);
        const row = () =>
          sheet.element.querySelector(`.em-data-table__row[data-effect-id="${effect!.id}"]`);
        await window.__waitFor(() => row(), { label: "効果の行の描画" });

        row()!.querySelector<HTMLElement>("[data-action=toggleEffect]")!.click();
        await window.__waitFor(() => actor.effects.get(effect!.id)?.disabled, {
          soft: true,
          label: "無効化の反映",
        });
        const disabled = actor.effects.get(effect!.id)?.disabled === true;

        await actor.deleteEmbeddedDocuments("ActiveEffect", [effect!.id]);
        sheet.changeTab("skills", "primary");

        const ok =
          sections.join(",") === "temporary,passive,inactive" && emptyInPlay === 0 && disabled;
        return {
          ok,
          detail: `編集の区分=${sections.join("/") || "なし"} 閲覧の空の帯=${emptyInPlay} 閲覧モードの無効化=${disabled}`,
        };
      },
      TAG,
    ),
  );

  // 共鳴者の行partial（segments）がNPCでも配線ごと動くことを見る。段のラジオは
  // submitOnChange が書き、選択中の段をもう一度押すと selectSegment が 0 に戻す
  await check("npcの技能タブの段入力がレベルを書く", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_npc`, "npc");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        sheet.changeTab("skills", "primary");
        await window.__setMode(sheet, "edit");

        // insight は fixture では Lv.0
        const segment = () =>
          sheet.element.querySelector<HTMLInputElement>(
            'input[name="system.skills.insight.level"][value="2"]',
          );
        if (!segment()) {
          await window.__setMode(sheet, "play");
          return { ok: false, detail: "段入力が描かれていない" };
        }

        segment()!.click();
        await window.__waitFor(() => actor.system.skills.insight.level === 2, {
          soft: true,
          label: "レベルの書き込み",
        });
        const written = actor.system.skills.insight.level;

        await window.__waitFor(() => segment()?.checked === true, {
          soft: true,
          label: "段の再描画",
        });
        segment()!.click();
        await window.__waitFor(() => actor.system.skills.insight.level === 0, {
          soft: true,
          label: "未修得への戻し",
        });
        const cleared = actor.system.skills.insight.level;
        await window.__setMode(sheet, "play");

        const ok = written === 2 && cleared === 0;
        return { ok, detail: `Lv.0 → 段2クリックで${written} → もう一度押して${cleared}` };
      },
      TAG,
    ),
  );

  await check("kaiシートが3タブを持ち、切り替えで表示が移る", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_kai`, "kai").sheet;
        if (!sheet.rendered) await sheet.render(true);

        const tabs = [...sheet.element.querySelectorAll<HTMLElement>("nav.tabs [data-tab]")].map(
          (el) => el.dataset.tab,
        );
        const active = () =>
          sheet.element.querySelector<HTMLElement>("section.tab.active")?.dataset.tab;
        const initial = active();
        sheet.changeTab("attacks", "primary");
        const afterChange = active();
        sheet.changeTab("status", "primary");

        const ok =
          tabs.join(",") === "status,attacks,effects" &&
          initial === "status" &&
          afterChange === "attacks";
        return { ok, detail: `タブ=${tabs.join("/")} 初期=${initial} 切替→${afterChange}` };
      },
      TAG,
    ),
  );

  await check("kaiの攻撃タブで攻撃の追加・使用・削除ができる", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_kai`, "kai");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        sheet.changeTab("attacks", "primary");

        // 追加と削除は組み立ての操作なので編集モードで
        await window.__setMode(sheet, "edit");
        const rows = () => sheet.element.querySelectorAll(".em-kai__attack").length;
        const before = actor.system.attacks.length;

        sheet.element.querySelector<HTMLElement>("[data-action=addAttack]")!.click();
        await window.__waitFor(() => actor.system.attacks.length === before + 1, {
          soft: true,
          label: "攻撃の追加",
        });
        await window.__waitFor(() => rows() === before + 1, { soft: true, label: "行の追加" });
        const added = actor.system.attacks.length;

        sheet.element
          .querySelector<HTMLElement>(
            `.em-kai__attack[data-attack-index="${added - 1}"] [data-action=deleteAttack]`,
          )!
          .click();
        await window.__waitFor(() => actor.system.attacks.length === before, {
          soft: true,
          label: "攻撃の削除",
        });

        // 使用は卓中の操作なので閲覧モードで。名前を押すと攻撃カードが出る
        await window.__setMode(sheet, "play");
        const messagesBefore = game.messages.size;
        sheet.element
          .querySelector<HTMLElement>(
            '.em-kai__attack[data-attack-index="0"] [data-action=useAttack]',
          )!
          .click();
        await window.__waitFor(() => game.messages.size > messagesBefore, {
          soft: true,
          label: "攻撃カードの作成",
        });
        const card = window.__messages().at(-1);
        sheet.changeTab("status", "primary");

        const ok =
          added === before + 1 &&
          actor.system.attacks.length === before &&
          card?.type === "kaiAttack";
        return {
          ok,
          detail: `追加 ${before}→${added} 削除→${actor.system.attacks.length} 使用→${card?.type}`,
        };
      },
      TAG,
    ),
  );

  await check("kaiの効果タブが編集で3区分を描き、効果の行が乗る", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_kai`, "kai");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        // 区分の帯は、編集モードでは3つとも出す（作成の ＋ を置く場所）。閲覧モードでは
        // 中身のある区分だけを出すので、空の帯が残っていないことを見る
        const sectionEls = () => [
          ...sheet.element.querySelectorAll<HTMLElement>("section.tab.effects [data-effect-type]"),
        ];
        await window.__setMode(sheet, "edit");
        sheet.changeTab("effects", "primary");
        const sections = sectionEls().map((el) => el.dataset.effectType);
        await window.__setMode(sheet, "play");
        sheet.changeTab("effects", "primary");
        const emptyInPlay = sectionEls().filter(
          (el) => !el.querySelector(".em-data-table__row"),
        ).length;

        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
          { name: `${tag}_kai効果`, img: "icons/svg/aura.svg" },
        ]);
        const row = () =>
          sheet.element.querySelector(`.em-data-table__row[data-effect-id="${effect!.id}"]`);
        await window.__waitFor(() => row(), { label: "効果の行の描画" });
        const rendered = !!row();

        await actor.deleteEmbeddedDocuments("ActiveEffect", [effect!.id]);
        sheet.changeTab("status", "primary");

        const ok =
          sections.join(",") === "temporary,passive,inactive" && emptyInPlay === 0 && rendered;
        return {
          ok,
          detail: `編集の区分=${sections.join("/") || "なし"} 閲覧の空の帯=${emptyInPlay} 行の描画=${rendered}`,
        };
      },
      TAG,
    ),
  );

  await check("npc・kaiのHP/MPを閲覧モードで直接減らせる", () =>
    assertInPage(
      page,
      async (tag) => {
        const results = [];
        for (const type of ["npc", "kai"] as const) {
          const sheet = window.__actor(`${tag}_${type}`, type).sheet;
          if (!sheet.rendered) await sheet.render(true);
          await window.__setMode(sheet, "play");

          // 卓中に減っていく値なので、閲覧モードでも入力でなければならない
          const inputs = ["hp", "mp"].map((key) =>
            sheet.element.querySelector<HTMLInputElement>(
              `input[name="system.resources.${key}.value"]`,
            ),
          );
          if (inputs.some((input) => !input)) {
            return { ok: false, detail: `${type}: 閲覧モードに現在値の入力が無い` };
          }
          results.push(`${type}=${inputs.map((input) => input!.value).join("/")}`);
        }
        return { ok: true, detail: results.join(" ") };
      },
      TAG,
    ),
  );

  await check("kaiの最大値は編集モードだけで入力できる", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_kai`, "kai").sheet;
        if (!sheet.rendered) await sheet.render(true);
        const maxInput = () =>
          !!sheet.element.querySelector('input[name="system.resources.hp.max"]');

        await window.__setMode(sheet, "play");
        const play = maxInput();
        await window.__setMode(sheet, "edit");
        const edit = maxInput();
        await window.__setMode(sheet, "play");

        return { ok: !play && edit, detail: `最大値の入力 閲覧=${play} 編集=${edit}` };
      },
      TAG,
    ),
  );

  await check("npcの基本技能は選んだものだけが閲覧モードに出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_npc`, "npc");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        const before = [...actor.system.shownBaseSkills];

        try {
          // 何も選ばれていなければ、基本技能の見出しごと出ない
          await actor.update({ "system.shownBaseSkills": [] });
          await window.__setMode(sheet, "play");
          const empty = sheet.element.querySelectorAll("[data-roll-type=base-skill]").length;

          // 編集モードは選ぶ場所なので、選択によらず13件すべてを出す
          await window.__setMode(sheet, "edit");
          const boxes = sheet.element.querySelectorAll('[data-action="toggleBaseSkill"]').length;

          // 1つ選ぶと、その1つだけが行として並ぶ
          await actor.update({ "system.shownBaseSkills": ["negotiations"] });
          await window.__setMode(sheet, "play");
          const chips = sheet.element.querySelectorAll(
            ".em-skill-row a[data-roll-type=base-skill]",
          ).length;

          const all = Object.keys(CONFIG.EMOKLORE.baseSkills).length;
          const ok = empty === 0 && boxes === all && chips === 1;
          return {
            ok,
            detail: `未選択${empty}件 ／ 編集のチェック${boxes}/${all} ／ 1件選択→${chips}件`,
          };
        } finally {
          await actor.update({ "system.shownBaseSkills": before });
          await window.__setMode(sheet, "play");
        }
      },
      TAG,
    ),
  );

  await check("npcのHP/MPが共鳴者と同じアイコンで出る", () =>
    assertInPage(
      page,
      async (tag) => {
        const sheet = window.__actor(`${tag}_npc`, "npc").sheet;
        if (!sheet.rendered) await sheet.render(true);
        const el = sheet.element;
        const hp = !!el.querySelector(".em-actor-header__resource-icon.fa-heart");
        const mp = !!el.querySelector(".em-actor-header__resource-icon.fa-wand-magic-sparkles");
        // 「現在」の生ラベルは出ていない（アイコンに置き換えた）
        const noLabel = !(
          el.querySelector(".em-actor-header__resources")?.textContent ?? ""
        ).includes("現在");
        return {
          ok: hp && mp && noLabel,
          detail: `HP=fa-heart:${hp} MP=fa-wand-magic-sparkles:${mp} 「現在」なし=${noLabel}`,
        };
      },
      TAG,
    ),
  );

  // 画像の選択は本体の editImage アクションが開く。`data-edit` だけでは押しても何も起きない
  await check("npc・怪異の立ち絵を押すと画像を選び直せる", () =>
    assertInPage(
      page,
      async (tag) => {
        const { FilePicker } = foundry.applications.apps;
        const chosen = "icons/svg/aura.svg";
        const results = [];
        for (const type of ["npc", "kai"] as const) {
          const actor = window.__actor(`${tag}_${type}`, type);
          const sheet = actor.sheet;
          if (!sheet.rendered) await sheet.render(true);
          await window.__setMode(sheet, "edit");

          sheet.element.querySelector<HTMLElement>("img[data-edit=img]")!.click();
          const picker = await window.__waitFor(
            () =>
              [...foundry.applications.instances.values()].find(
                (app) => app instanceof FilePicker && app.rendered,
              ),
            { soft: true, timeout: 3000, label: "画像の選択" },
          );
          if (!(picker instanceof FilePicker)) {
            await window.__setMode(sheet, "play");
            return { ok: false, detail: `${type}: 押しても画像の選択が開かない` };
          }

          // 選んだあとの保存まで見る。フォームの送信は本体のコールバックが行う
          const img = () => foundry.utils.getProperty(actor, "img");
          const before = img();
          picker.callback?.(chosen, picker);
          await picker.close();
          const saved = await window.__waitFor(() => img() === chosen, {
            soft: true,
            label: "画像の保存",
          });
          await actor.update({ img: before });
          await window.__setMode(sheet, "play");
          if (!saved) return { ok: false, detail: `${type}: 選んだ画像が保存されない` };
          results.push(type);
        }
        return { ok: true, detail: `${results.join("・")} とも、選択が開いて保存される` };
      },
      TAG,
    ),
  );

  await check("npc・kaiのシート本体がスクロールできる", () =>
    assertInPage(
      page,
      async (tag) => {
        const results = [];
        // タブ化で、タブのパートがスクロールの単位になった（npc・kai とも）
        for (const [type, sel] of [
          ["npc", "section.tab.active"],
          ["kai", "section.tab.active"],
        ] as const) {
          const sheet = window.__actor(`${tag}_${type}`, type).sheet;
          if (!sheet.rendered) await sheet.render(true);
          // 編集モードは全項目が出て確実にはみ出す。枠を小さくして溢れさせる
          await window.__setMode(sheet, "edit");
          await sheet.setPosition({ height: 220 });
          const part = sheet.element.querySelector(sel)!;
          await window.__waitFor(() => part.scrollHeight > part.clientHeight + 4, {
            soft: true,
            label: `${type}のはみ出し`,
          });
          const overflowY = getComputedStyle(part).overflowY;
          const scrolls =
            (overflowY === "auto" || overflowY === "scroll") &&
            part.scrollHeight > part.clientHeight + 4;
          results.push(
            `${type}=${scrolls}(${overflowY} ${part.scrollHeight}>${part.clientHeight})`,
          );
          await window.__setMode(sheet, "play");
          if (!scrolls) return { ok: false, detail: results.join(" ") };
        }
        return { ok: true, detail: results.join(" ") };
      },
      TAG,
    ),
  );

  // ラベルは systemFields から引く。**綴りを間違えると空文字になる** — Handlebars は
  // 無い値を黙って空で返すので、未解決キーの検査（生の `EMOKLORE.…` を探す）では拾えない
  await check("npc・怪異のラベルがスキーマから引けている", () =>
    assertInPage(
      page,
      async (tag) => {
        const empty = [];
        const seen = [];
        for (const [type, targets] of [
          ["npc", [".em-actor-header__resource"]],
          ["kai", [".em-kai__stat", ".em-kai__field"]],
        ] as const) {
          const sheet = window.__actor(`${tag}_${type}`, type).sheet;
          if (!sheet.rendered) await sheet.render(true);
          await window.__setMode(sheet, "edit");

          for (const selector of targets) {
            for (const row of sheet.element.querySelectorAll<HTMLElement>(selector)) {
              // ラベルは行の先頭の span（怪異）か、tooltip（NPCはアイコンだけなので）
              const text = row.querySelector("span")?.textContent?.trim() ?? "";
              const tooltip = row.dataset.tooltip ?? "";
              const label = tooltip || text;
              seen.push(label);
              if (!label) empty.push(`${type} ${selector}`);
            }
          }
          await window.__setMode(sheet, "play");
        }

        return {
          ok: empty.length === 0 && seen.length > 0,
          detail:
            empty.length === 0
              ? `${seen.length}件すべてラベルあり（${seen.slice(0, 4).join(" / ")}…）`
              : `空のラベル: ${empty.join(", ")}`,
        };
      },
      TAG,
    ),
  );

  // 行の開く・消すはアクターシートの基底が持つ。行の解決を data-item-id の手辿りではなく
  // getEmbeddedDocument に任せているので、data-document-class が付いていないと何も起きない。
  // 武器行はタブ化でアイテムタブの em-data-table に移った（共鳴者と同じ表）
  await check("npcの武器行を開けて消せる", () =>
    assertInPage(
      page,
      async (tag) => {
        const actor = window.__actor(`${tag}_npc`, "npc");
        const sheet = actor.sheet;
        if (!sheet.rendered) await sheet.render(true);
        await window.__setMode(sheet, "edit");
        sheet.changeTab("items", "primary");

        const item = actor.itemTypes.weapon![0]!;
        const row = () =>
          sheet.element.querySelector(`.em-data-table__row[data-item-id="${item.id}"]`);

        row()!.querySelector<HTMLElement>("[data-action=viewDoc]")!.click();
        await window.__waitFor(() => item.sheet?.rendered, { label: "武器シートの表示" });
        const opened = item.sheet.rendered;
        await item.sheet.close();

        row()!.querySelector<HTMLElement>("[data-action=deleteDoc]")!.click();
        await window.__waitFor(() => !actor.items.get(item.id), { label: "武器の削除" });
        await window.__waitFor(() => !row(), { label: "行の消失" });

        sheet.changeTab("skills", "primary");
        await window.__setMode(sheet, "play");

        return {
          ok: opened && !actor.items.get(item.id),
          detail: opened ? "開く→武器シート / 消す→行ごと消えた" : "武器シートが開かなかった",
        };
      },
      TAG,
    ),
  );
};
