// GitHub Issue/PRの状態の問い合わせと、照合した結果の報告。check:roadmap と
// check:issue-refs が共有する。
// リポジトリは system.json の url が正。到達できなかった番号は unreachable に積んで
// 返し、呼び出し側は落とさずスキップする（チェックをネットワークに依存させない）
import { readFileSync } from "node:fs";

export type IssueState = "open" | "closed" | "missing";

export const fetchIssueStates = async (numbers: Iterable<number>) => {
  const { url }: { url: string } = JSON.parse(readFileSync("system.json", "utf-8"));
  const repo = new URL(url).pathname.replace(/^\/+|\/+$/g, "");
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;

  const fetchState = async (number: number): Promise<IssueState> => {
    const response = await fetch(`https://api.github.com/repos/${repo}/issues/${number}`, {
      headers: {
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 404) return "missing";
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const issue: { state: "open" | "closed" } = await response.json();
    return issue.state;
  };

  const list = [...numbers];
  const states = new Map<number, IssueState>();
  const unreachable: string[] = [];
  const results = await Promise.allSettled(list.map(fetchState));
  for (const [index, number] of list.entries()) {
    // allSettled は渡した並びのまま返す
    const result = results[index]!;
    if (result.status === "fulfilled") states.set(number, result.value);
    else unreachable.push(`#${number}（${result.reason?.message ?? result.reason}）`);
  }
  return { repo, states, unreachable };
};

type Found = Awaited<ReturnType<typeof fetchIssueStates>>;

/** 照合した結果を報告する。規約に合わないものがあれば exit 1 */
export const reportIssueRefs = (
  { states, unreachable }: Found,
  {
    name,
    refs,
    problems,
    ok,
    ng,
    fix,
  }: {
    /** 行の頭に付けるチェックの名前 */
    name: string;
    /** 照合の対象にした参照 */
    refs: { number: number }[];
    problems: string[];
    ok: string;
    ng: string;
    /** 直す先の案内 */
    fix: string;
  },
) => {
  if (unreachable.length > 0) {
    console.warn(
      `GitHub APIに到達できなかったので ${unreachable.length}件をスキップ: ${unreachable.join(", ")}`,
    );
  }
  if (problems.length > 0) {
    console.error(`${ng}: ${problems.length}件`);
    for (const entry of problems) console.error(`  - ${entry}`);
    console.error(fix);
    process.exit(1);
  }
  // 「照合していないのに緑」を OK と読ませない。スキップはスキップと言う
  if (states.size === 0) {
    console.log(`${name} SKIP: GitHub APIに到達できず、1件も照合していない`);
    return;
  }
  const verified = refs.filter((ref) => states.has(ref.number)).length;
  const total = new Set(refs.map((ref) => ref.number)).size;
  console.log(`${name} OK: ${verified}件${ok}（照合 ${states.size}/${total}件）`);
};
