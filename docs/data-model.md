# データモデル

保存する値のうち、**スキーマを読んでも分からないこと**と、[効果（ActiveEffect）](/active-effect)や式で指すパスとキーをまとめる。フィールドの一覧・型・既定値は `module/data/` が正で、ここには写さない（表示名は `lang/ja.json` の `FIELDS`）。

## 種別を足すとき

**種別は `system.json` の `documentTypes` と `CONFIG.*.dataModels` の両方に書く。** `documentTypes` に無い種別を `dataModels` に登録すると、作成できないのに `system` の型だけが増えて嘘になる（警告も出ない）。

## マイグレーション機構は無い

`migrateData` / `shimData` / `LenientSchemaField` のいずれも実装しておらず、保存データにバージョンを刻んでもいない。つまり**configのキーを改名すると、古いデータは行き場を失ってそのまま残る**。

キーを変えるときは値を移す仕組みを自分で書く必要がある。日本語の表示名を変えるだけなら `lang/ja.json` を直せばよく、キーは触らなくてよい。

## 効果と式で指すパス

共鳴者（`character`）と人間NPC（`npc`）のパス。`<…>` に入るキーは[下の表](#キーの一覧)にある。効果の属性キーには `system.` を付け、`@` で参照するときは付けない。

| パス | 値 |
|---|---|
| `characteristics.<能力値>.value` | 能力値。1〜6 |
| `skills.<技能>.level` | 技能レベル。0〜3 |
| `skills.<技能>.target` / `baseSkills.<基本技能>.target` | 判定値。**計算して出す値** |
| `customSkills.<アイテムid>.level` | カスタム技能のレベル。0〜3 |
| `resources.hp.value` / `resources.mp.value` | 現在HP・現在MP |
| `resources.hp.max` / `resources.mp.max` | 最大HP・最大MP。**計算して出す値** |
| `resources.resonance.value` | 〈∞共鳴〉。共鳴者だけが持つ |
| `initiative` | 行動値。**計算して出す値** |
| `armor` | 装備中の防具の防御力の合計。**計算して出す値** |

**計算して出す値は保存しない。** 能力値や技能レベルから毎回入れ直すので、効果で直接動かすなら `phase: "final"` を選ぶ（[アーキテクチャ](/architecture)「効果（ActiveEffect）の載せ方」）。

判定への修正は、次の場所の `mod` に集まる。どれも `bonus`（ダイス数）・`target`（判定値）・`success`（成功数）の3値を持つ。

| パス | 効く範囲 |
|---|---|
| `mod` | すべての判定 |
| `characteristics.<能力値>.mod` | その能力値を使う判定 |
| `skillGroups.<技能グループ>.mod` | その系統の判定 |
| `skills.<技能>.mod` / `baseSkills.<基本技能>.mod` / `customSkills.<アイテムid>.mod` | その技能の判定 |
| `resources.resonance.mod` | 共鳴判定 |

怪異（`kai`）は能力値も技能も持たない別形状で、`resources.hp` / `resources.mp` の最大値も `initiative` もシナリオが与える値として保存する。

## スキーマから読めないこと

- **共鳴感情の `surface` / `hidden` / `root` に入るのは、自由記述ではなく共鳴感情のキー。** `choices` を付けていないのでスキーマは何も強制せず、生の文字列を入れるとシートが未解決のi18nキーを表示する
- **その3枠を配列に畳まない。** ルーツだけが属性一致の判定対象なので、畳むと「ルーツが2つある」状態が表現できてしまう
- **`customSkills` のキーはアイテムのid。** 技能を消して作り直すと、その技能を指していた効果は宙に浮く
- **HTMLField は `system.json` の `htmlFields` にも宣言する**
- **チャットカードは表示に要る値を使用時に焼き込む。** 武器・反応アイテム・アクターを消したあとでも過去のカードが読めるようにするため。uuidは参照用に別で持ち、描画をそこに依存させない
- **DLが出す要求カードと結果カードは、出したら変わらない。** 本体は作成者にしか OWNER を返さない（`ChatMessage#getUserLevel`）ので、PLはカードへ書き戻せない。各自の結果は別のメッセージとして並べる
- **`flags.emoklore.externalUrl`** だけがスキーマの外にある。キャラクター保管所から取り込んだときの元URL

## Item `skill`

カスタム技能の**正はアイテム側**で、アクターの `system.customSkills` は効果の着地点として毎回作り直す写し。固定35技能と別に持つ理由と、Itemのスキーマで表現できないぶんの決めは [アーキテクチャ](/architecture)「検討して見送ったもの」にある。

**特化（分野）は持たない。** コンペンディウムに技能集は同梱していないが、ワールド内に作れば配布も受け渡しも本体任せで動く。

## キーの一覧

日本語名との対応は `npm run check:schema-doc` が `module/config/` と突き合わせている。能力値や技能グループの割り当ては `module/config/` が正。

### 能力値

| キー | 名前 |
|---|---|
| `physical` | 身体 |
| `dexterity` | 器用 |
| `mentality` | 精神 |
| `sensitivity` | 五感 |
| `intelligence` | 知力 |
| `charisma` | 魅力 |
| `sociality` | 社会 |
| `fortune` | 運勢 |

### 技能

| キー | 名前 |
|---|---|
| `search` | 検索 |
| `insight` | 洞察 |
| `mapping` | マッピング |
| `instinct` | 直感 |
| `appraisal` | 鑑定 |
| `keenObservation` | 観察眼 |
| `listen` | 聞き耳 |
| `taste` | 毒見 |
| `threatDetection` | 危機察知 |
| `spiritualSense` | 霊感 |
| `etiquette` | 社交術 |
| `debate` | ディベート |
| `charm` | 魅了 |
| `psychology` | 心理 |
| `specializedKnowledge` | 専門知識 |
| `insider` | 事情通 |
| `industryKnowledge` | 業界 |
| `speed` | スピード |
| `strength` | ストレングス |
| `acrobatics` | アクロバット |
| `dive` | ダイブ |
| `martialArt` | 武術 |
| `secretTechnique` | 奥義 |
| `rangedAttack` | 射撃 |
| `endurance` | 耐久 |
| `grit` | 根性 |
| `medicine` | 医術 |
| `resurrection` | 蘇生 |
| `technique` | 技巧 |
| `art` | 芸術 |
| `pilot` | 操縦 |
| `cipher` | 暗号 |
| `computer` | 電脳 |
| `stealth` | 隠匿 |
| `strongLuck` | 強運 |

### 基本技能

| キー | 名前 |
|---|---|
| `investigation` | 調査 |
| `perception` | 知覚 |
| `negotiations` | 交渉 |
| `knowledge` | 知識 |
| `news` | ニュース |
| `athletic` | 運動 |
| `fight` | 格闘 |
| `throw` | 投擲 |
| `survival` | 生存 |
| `self` | 自我 |
| `treatment` | 手当て |
| `handiwork` | 細工 |
| `luck` | 幸運 |

### 技能グループ

基本技能と同じ綴りのキーを使うが別のテーブルなので、表示名は「調査」と「調査系」のように異なる。

| キー | 名前 |
|---|---|
| `investigation` | 調査系 |
| `perception` | 知覚系 |
| `negotiations` | 交渉系 |
| `knowledge` | 情報系 |
| `athletic` | 運動系 |
| `survival` | 生存系 |
| `unique` | 特殊 |

### 感情属性

| キー | 名前 |
|---|---|
| `desire` | 欲望 |
| `passion` | 情念 |
| `ideal` | 理想 |
| `relationship` | 関係 |
| `wound` | 傷 |

### ハウリング反応の分類

表示だけに使うラベルで、公式サイトにもゲーム上の働きの規定は無い。

| キー | 名前 |
|---|---|
| `reflex` | 反射 |
| `denial` | 否認 |
| `agitation` | 翻弄 |
| `rejection` | 拒絶 |
| `attunement` | 同調 |
| `acceptance` | 受容 |
| `unclassified` | 分類不能 |
