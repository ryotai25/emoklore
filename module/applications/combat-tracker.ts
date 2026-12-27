import type { CharacteristicKey } from "../config/characteristics";
import { characteristics, isCharacteristicKey } from "../config/characteristics";
import { initiativePresets, isInitiativePresetKey } from "../config/initiative";
import type { SkillKey } from "../config/skills";
import { isSkillKey, skills } from "../config/skills";
import { systemPath } from "../constants";
import { EmokloreCombat } from "../documents/combat";
import { typedEntries } from "../utils/object";

const { CombatTracker } = foundry.applications.sidebar.tabs;

const BAR_TEMPLATE = systemPath("templates/combat/initiative-bar.hbs");

/**
 * 描画オプション。本体は更新のたびに差分（`renderData`）を載せてくるが、
 * `ApplicationRenderOptions` の型定義には無いので受け取る側で足す
 * （`client/applications/_types.mjs:73-88`）。
 */
// oxlint-disable-next-line typescript/no-redundant-type-constituents -- 本体の型が解けず any になる。使う形を書き残しておく
type RenderOptions = Parameters<InstanceType<typeof CombatTracker>["_onRender"]>[1] & {
  renderData?: unknown;
};

/**
 * 表示中のCombatに一致しない差分を落とす。**本体のバグ避け（#100）。本体が直るまで外さない。**
 *
 * 本体の `CombatTracker#_onRender` は `let data = {}` を置いたあと
 * `if (Array.isArray(renderData)) data = renderData.find(d => d._id === this.viewed?.id)`
 * で上書きし、見つからなくても `"turn" in data` を見る
 * （v14.365 / `client/applications/sidebar/tabs/combat-tracker.mjs:184-188`）。
 * 表示していないCombatが更新されると find が undefined を返して TypeError になる。
 * 更新の render は await されないので、未処理のPromise拒否としてコンソールに出続ける。
 *
 * 配列でなくして渡せば本体は `data = {}` のまま進み、飛ぶのはアクティブなcombatantへの
 * スクロール追従だけになる。**表示していないCombatの更新なので、追従すべきものが無い。**
 * 一致する差分があるときは素通しするので、本来の追従は効いたままになる。
 */
const dropUnviewedRenderData = (
  options: RenderOptions,
  // 本体の `this.viewed?.id` と同じ値を受ける。表示中のCombatが無ければ null になり、
  // どの差分にも一致しない（＝そのときこそ本体が落ちる）
  viewedId: string | null | undefined,
): RenderOptions => {
  const { renderData } = options;
  if (!Array.isArray(renderData)) return options;

  const changes: ReadonlyArray<{ _id?: string }> = renderData;
  if (changes.some((change) => change._id === viewedId)) return options;

  return { ...options, renderData: undefined };
};

/**
 * イニシアチブ基準の選択バーを後付けする CombatTracker。
 *
 * 本体トラッカーはApplicationV2。PARTを差し替えず、_onRender でバーを注入する
 * （issueが挙げる ryuutama の手法）。GMが基準（能力値＋技能）を選ぶと system に保存し、
 * 「全員再算出」で全Combatantへ反映する。プレイヤーには現在の基準を読み取り専用で見せる。
 */
export class EmokloreCombatTracker extends CombatTracker {
  override async _onRender(
    context: Parameters<InstanceType<typeof CombatTracker>["_onRender"]>[0],
    options: RenderOptions,
  ): Promise<void> {
    await super._onRender(context, dropUnviewedRenderData(options, this.viewed?.id));
    await this.#renderInitiativeBar();
  }

  /** 基準バーを描いて注入する。combat.system の変更を映すため毎回入れ直す */
  async #renderInitiativeBar(): Promise<void> {
    this.element.querySelector(".em-initiative-basis")?.remove();

    const combat = this.viewed;
    if (!(combat instanceof EmokloreCombat)) return;

    const html = await foundry.applications.handlebars.renderTemplate(
      BAR_TEMPLATE,
      this.#barContext(combat),
    );
    const fragment = document.createElement("template");
    fragment.innerHTML = html;
    const bar = fragment.content.firstElementChild;
    if (!bar) return;

    // ヘッダの直後（トラッカーリストの前）に差す。無ければ先頭に置く
    const header = this.element.querySelector('[data-application-part="header"]');
    if (header) header.insertAdjacentElement("afterend", bar);
    else this.element.prepend(bar);

    if (isGamemaster()) this.#activateBarListeners(bar, combat);
  }

  #barContext(combat: EmokloreCombat) {
    const { characteristic, skill } = combat.system;
    const presets = typedEntries(initiativePresets).map(([key, preset]) => ({
      key,
      label: preset.label,
      selected: preset.characteristic === characteristic && (preset.skill ?? "") === skill,
    }));
    return {
      isGM: isGamemaster(),
      basisLabel: basisLabel(characteristic, skill),
      presets,
      customSelected: !presets.some((preset) => preset.selected),
      characteristics: typedEntries(characteristics).map(([key, config]) => ({
        key,
        label: config.label,
        selected: key === characteristic,
      })),
      skills: typedEntries(skills).map(([key, config]) => ({
        key,
        label: config.label,
        selected: key === skill,
      })),
      noSkill: skill === "",
    };
  }

  #activateBarListeners(bar: Element, combat: EmokloreCombat): void {
    const preset = bar.querySelector<HTMLSelectElement>('[data-em="preset"]');
    preset?.addEventListener("change", () => {
      const { value } = preset;
      // 「カスタム」など基準を持たない選択は無視する
      if (!isInitiativePresetKey(value)) return;
      const basis = initiativePresets[value];
      void combat.update({
        system: { characteristic: basis.characteristic, skill: basis.skill ?? "" },
      });
    });

    const characteristic = bar.querySelector<HTMLSelectElement>('[data-em="characteristic"]');
    characteristic?.addEventListener("change", () => {
      const { value } = characteristic;
      if (isCharacteristicKey(value)) void combat.update({ system: { characteristic: value } });
    });

    const skill = bar.querySelector<HTMLSelectElement>('[data-em="skill"]');
    skill?.addEventListener("change", () => {
      const { value } = skill;
      // 空文字は「技能なし」。それ以外は技能キーのときだけ通す
      if (value === "" || isSkillKey(value)) void combat.update({ system: { skill: value } });
    });

    bar.querySelector('[data-em="recompute"]')?.addEventListener("click", () => {
      void combat.recomputeAll();
    });
  }
}

/** 現在のユーザーがGMか */
function isGamemaster(): boolean {
  return game.user?.isGM ?? false;
}

/** 【身体】＋〈スピード〉のような基準の表示文字列 */
function basisLabel(characteristic: CharacteristicKey, skill: SkillKey | ""): string {
  const name = characteristics[characteristic].label;
  if (!skill) return _loc("EMOKLORE.Format.characteristicName", { name });

  return _loc("EMOKLORE.Format.initiativeBasis", {
    characteristic: name,
    skill: skills[skill].label,
  });
}
