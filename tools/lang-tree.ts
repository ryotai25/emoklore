/** lang/*.json の木。葉は訳文 */
export type LangTree = { [key: string]: string | LangTree };

/** 葉を `EMOKLORE.Foo.bar` の形のキーと訳文の組にして並べる */
export const flatten = (tree: LangTree, prefix = ""): [key: string, value: string][] =>
  Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return value !== null && typeof value === "object" ? flatten(value, path) : [[path, value]];
  });
