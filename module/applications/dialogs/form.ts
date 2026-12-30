/**
 * 入力を1回だけ尋ねるダイアログの土台。
 *
 * 状態を持たず入力を受け取るだけのダイアログは `DialogV2.prompt` に載せている
 * （使い分けは docs/ui-design.md）。開き方の決まりごとと、フォームの読み方をここに集める。
 */

type DialogAction = (event: Event, target: HTMLElement) => void | Promise<void>;

/**
 * フォームを尋ねて、読み取った値を返す。閉じられた場合は null。
 *
 * **`read` は必ず値を返すこと。** 本体の `_onSubmit` は `(await callback()) ?? button.action`
 * と書かれており（`client/applications/api/dialog.mjs`）、null を返すと結果が文字列 `"ok"` に
 * すり替わったうえでダイアログも閉じる。
 *
 * @param title 本体が `_loc` を通すので、キーのまま渡せる。`okLabel` も同じ
 * @param actions content 内の `data-action`。ApplicationV2 のアクション機構が振り分ける
 */
export async function promptForm<T extends object>({
  title,
  content,
  okLabel,
  read,
  actions = {},
}: {
  title: string;
  content: string;
  okLabel: string;
  read: (form: HTMLFormElement) => T;
  actions?: Record<string, DialogAction>;
}): Promise<T | null> {
  const config = {
    // DialogV2 の既定の classes は ["dialog"] だけで emoklore も standard-form も
    // 付かない。本体のフォーム体系に乗せるには明示的に渡す必要がある
    classes: ["emoklore", "standard-form"],
    window: { title },
    content,
    ok: {
      label: okLabel,
      callback: (_event: Event, button: HTMLElement) => read(formOf(button)),
    },
    actions,
    // 閉じられた場合はnullで返る。rejectCloseで例外にすると本物のエラーを握り潰しやすい
    rejectClose: false,
  };

  // prompt は static メソッドで中身が this.wait(...) なので、変数に取り出して呼ぶと
  // thisが外れて壊れる。必ずメソッドとして呼ぶこと
  const result: T | null | undefined = await foundry.applications.api.DialogV2.prompt(config);

  return result ?? null;
}

/** ダイアログの中の要素から、属しているフォームを引く */
export const formOf = (element: HTMLElement): HTMLFormElement => {
  const form = element.closest("form");
  if (!form) throw new Error("emoklore | ダイアログのフォームが見つからない");

  return form;
};

/**
 * name から入力欄を引く。
 *
 * テンプレートと食い違っていれば投げる。型だけ名乗らせると、select を input として読んだ
 * ときに `valueAsNumber` などが undefined のまま先へ流れる。
 */
export const fieldOf = <T>(form: HTMLFormElement, name: string, type: new () => T): T => {
  const field = form.elements.namedItem(name);
  if (!(field instanceof type)) {
    throw new Error(`emoklore | 入力欄 ${name} が ${type.name} でない`);
  }

  return field;
};

/**
 * 数の入力欄を読む。空欄と数でない入力は0に倒す。
 *
 * `valueAsNumber` は input にしか無く、select で読むと undefined がそのまま先へ流れる。
 * 値の文字列から読めば、どちらでも同じに扱える。
 */
export const numberOf = (field: HTMLInputElement | HTMLSelectElement): number => {
  const value = Number(field.value);

  return Number.isFinite(value) ? value : 0;
};
