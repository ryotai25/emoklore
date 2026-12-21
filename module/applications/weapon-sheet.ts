import { systemPath } from "../constants";
import type { WeaponDataModel } from "../data/item-models";
import type { EmokloreItem } from "../documents/item";
import { enrichDocumentHTML } from "../utils/sheet";
import { formatDamagePreview, localizeAttackSkill, localizeRangeType } from "../utils/weapon";
import { EmokloreItemSheet } from "./item-sheet";
import type { EmokloreRenderOptions, WeaponContext } from "./types";

/**
 * weaponアイテムのシート。
 *
 * 項目が少ないのでタブは作らず、ヘッダと詳細の2パートだけにしている。
 * 寸法・クラス・モード切替は EmokloreItemSheet が持つ。
 */
export class EmokloreWeaponSheet extends EmokloreItemSheet {
  // このシートは registerSheet で types: ["weapon"] に限って登録しているので、
  // item は必ず武器。種別ごとのデータモデルは本体の型に出ないのでここで宣言する
  declare item: EmokloreItem & { system: WeaponDataModel };

  static override DEFAULT_OPTIONS = {
    ...super.DEFAULT_OPTIONS,
    classes: [...super.DEFAULT_OPTIONS.classes, "weapon"],
  };

  static override PARTS = {
    header: EmokloreItemSheet.HEADER_PART,
    detail: {
      template: systemPath("templates/item/weapon-detail.hbs"),
      templates: ["templates/partials/field.hbs"].map(systemPath),
      scrollable: [""],
    },
  };

  override async _prepareContext(options: EmokloreRenderOptions): Promise<WeaponContext> {
    // 基底はドキュメント種別を問わない形なので、document と system をここで具体的な型に差し替える
    const baseContext = await super._prepareContext(options);
    const system = this.item.system;

    return {
      ...baseContext,
      document: this.item,
      system,
      attackSkillLabel: localizeAttackSkill(system.skill),
      rangeTypeLabel: localizeRangeType(system.rangeType),
      // 近接武器の射程は間合いと同じ表示になるので、閲覧では出さない（同じことを2度書かない）。
      // 出すときは必ず記入済みの遠隔武器なので、射程はそのまま見せればよい
      showRange: system.rangeType === "ranged" && Boolean(system.range),
      damagePreview: formatDamagePreview(system.damageDie, system.attackPower),
      notesHTML: await enrichDocumentHTML(this.item, system.notes),
    };
  }
}
