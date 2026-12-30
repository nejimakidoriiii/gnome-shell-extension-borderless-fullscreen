# Issue #3：JSON 設定への変更

[Issue #3](https://github.com/nejimakidoriiii/gnome-shell-extension-borderless-fullscreen/issues/3)（updatedAt: `2026-12-29T15:28:02Z`）は公開承認後に新規作成された。要求と受入判断の出所は自由入力を整理した承認済みの修正版（Q13）。Issue の取得内容と一致しており、Issue から独自の条件は追加していない。

[要求一覧](requirements.md) · [分類表](classification.yaml) · [必須検証](verification.md)

既存の `specs/1` とは番号が独立している。旧仕様の初期登録 foot は引き継がない。`extension.js` の有効化時の登録、`selection.js` の登録以外の判定、既存の回帰試験は変更前の比較対象であり、新しい要求の根拠ではない。

## 対応と照合結果

右端は要求から決めた例と期待値。Gherkin は展開した前提・操作・結果がこの期待値と一致した。Quint のある行は下記の遷移検査でも一致した。「—」は非選定を表す。実装の合格を示す表ではない。

| REQ-ID | Gherkin | Quint | Alloy | Lean 4 | 必須検証 | 期待値・照合結果 |
|---|---|---|---|---|---|---|
| REQ-001 | [参照先](gherkin/config.feature) | — | — | — | U1 | 絶対指定なら /cfg 配下のみ |
| REQ-002 | [参照先](gherkin/config.feature) | — | — | — | U1 | 未設定・空・相対の各行で HOME 下の .config |
| REQ-003 | [参照先](gherkin/config.feature)、[編集直後](gherkin/config.feature)、[再有効化](gherkin/config.feature) | [enable、edit、snapshot](quint/config.qnt) | — | — | U1 U5 | 有効化時に一度、編集時は読まない |
| REQ-004 | [編集直後](gherkin/config.feature)、[再有効化](gherkin/config.feature) | [enable、edit、snapshot](quint/config.qnt) | — | — | U5 S1 | 編集直後は foot、再有効化で other |
| REQ-005 | [ファイル保全](gherkin/config.feature) | — | — | — | U6 | 欠落時に作成なし |
| REQ-006 | [ファイル保全](gherkin/config.feature) | — | — | — | U6 | 既存内容への書き込みなし |
| REQ-007 | [編集直後](gherkin/config.feature) | — | — | — | U5 | 変更監視の要求なし |
| REQ-008 | [配布内容](gherkin/config.feature) | — | — | — | D1 | 専用画面なし |
| REQ-009 | [完全一致](gherkin/config.feature) | — | — | — | U2 U4 S1 | app-ids の文字列配列から登録 |
| REQ-010 | [完全一致](gherkin/config.feature) | — | — | — | U2 | unknown 内の foot は対象外 |
| REQ-011 | [完全一致](gherkin/config.feature) | — | — | — | U2 | 空文字・空白付き・other は一致、空白除去や大小変換は不可 |
| REQ-012 | [完全一致](gherkin/config.feature) | — | — | — | U2 | 同一 ID 二件でも配置一回 |
| REQ-013 | [空配列](gherkin/config.feature) | [enable、snapshot](quint/config.qnt) | — | — | U3 S1 | Empty で対象なし |
| REQ-014 | [空配列](gherkin/config.feature) | [enable、snapshot](quint/config.qnt) | — | — | U3 | Empty で警告なし |
| REQ-015 | [失敗時の除外](gherkin/config.feature) | [enable、snapshot](quint/config.qnt) | — | — | U4 U5 | Invalid の七原因すべてで警告あり |
| REQ-016 | [失敗時の除外](gherkin/config.feature) | [enable、snapshot](quint/config.qnt) | — | — | U4 U5 | 七原因とも旧登録・部分採用・foot 代替なし |
| REQ-017 | [配布内容](gherkin/config.feature) | — | — | — | D1 | 専用 schema なし |
| REQ-018 | [配布内容](gherkin/config.feature) | — | — | — | D1 | metadata の参照なし |
| REQ-019 | [専用 schema なしの導入](gherkin/config.feature) | — | — | — | D1 | 導入・検査・試験で専用コンパイル不要 |
| REQ-020 | [専用 schema なしの導入](gherkin/config.feature) | — | — | — | D1 | JSON で試験可能 |
| REQ-021 | [利用案内](gherkin/config.feature) | — | — | — | D1 | README に旧説明なし |
| REQ-022 | [利用案内](gherkin/config.feature) | — | — | — | D1 | README に JSON 導入・設定方法あり |
| REQ-023 | [旧設定の保持](gherkin/config.feature) | — | — | — | U6 | JSON 欠落でも旧設定を読まない |
| REQ-024 | [旧設定の保持](gherkin/config.feature) | — | — | — | U6 | 旧登録を削除しない |
| REQ-025 | [旧設定の保持](gherkin/config.feature) | — | — | — | U6 | 旧登録を転記しない |
| REQ-026 | [利用案内](gherkin/config.feature) | — | — | — | D1 | 移行手順なし |
| REQ-027 | [配布内容](gherkin/config.feature) | — | — | — | D1 | 移行ツールなし |
| REQ-028 | [配布内容](gherkin/config.feature) | — | — | — | D1 S1 | OS・Shell・Mutter・Wayland の対象不変 |
| REQ-029 | [制御の維持](gherkin/config.feature) | — | — | — | S1 | 主画面の登録窓だけ全域配置 |
| REQ-030 | [制御の維持](gherkin/config.feature) | — | — | — | S1 | 入力中だけバー描画・入力を抑止 |
| REQ-031 | [必須試験の判定](gherkin/config.feature) | — | — | — | A1 | ビルド後に Docker 試験 |
| REQ-032 | [必須試験の判定](gherkin/config.feature) | — | — | — | A1 | 全件成功のみ合格、失敗・未実施は不可 |
| REQ-033 | [実機未検証](gherkin/config.feature) | — | — | — | A2 | 実機未確認だけでは不合格にしない |
| REQ-034 | [実機未検証](gherkin/config.feature) | — | — | — | A2 | 仮想だけなら実機未検証と表示 |
| REQ-035 | [実機未検証](gherkin/config.feature) | — | — | — | A2 | 手動手順・未確認範囲を記録 |

## 形式仕様の検査

`VERIFIER_DIR` は `scripts/verify.sh` を含むディレクトリ。リポジトリ直下で次を実行した。

```sh
bash "$VERIFIER_DIR/scripts/verify.sh" gherkin parse specs/3/gherkin/config.feature
bash "$VERIFIER_DIR/scripts/verify.sh" quint typecheck specs/3/quint/config.qnt
bash "$VERIFIER_DIR/scripts/verify.sh" quint run specs/3/quint/config.qnt --invariant=snapshot --witnesses='active and file == "Invalid" and ids.contains("foot")' --max-steps=5
bash "$VERIFIER_DIR/scripts/verify.sh" quint verify specs/3/quint/config.qnt --invariant=snapshot --max-steps=5
```

- Gherkin（全行）：構文解析と Examples 展開は終了コード 0、26 件。各行のタグと前提・操作・期待結果を照合した。参照先 4、保全 2、失敗 7、必須試験 3 の各展開で条件の差を確認。ステップ定義による受入テストは未実行。
- Quint（REQ-003、REQ-004、REQ-013〜REQ-016）：最終版の型検査、シミュレーション、有界検証はいずれも終了コード 0。10,000 実行中 544 実行で不正な内容に編集後も foot が登録された状態に到達した。深さ 5 まで反例なし。`enable → edit → disable → enable → edit` で再読み込み後の保持まで観測できる深さとした。
- REQ-003、REQ-004 の禁止遷移：`step` で操作前の active・file・ids・warning を保存し、`snapshot` は無効から有効になる場合以外の読み込み、有効のまま登録・警告が変わる遷移を拒む。再有効化直前のファイルが Valid なら foot、Other なら other になることを照合した。読み込みは一つのイベントとして抽象化し、実際の回数は U1・U5 で検証する。
- REQ-013〜REQ-016：初期ファイルと編集先の双方で Empty・Invalid を選べる。有効化直前が Empty なら空集合・警告なし、Invalid なら空集合・警告ありという期待をそれぞれ検査した。両者とも再編集・再有効化が可能で、終端状態ではない。

## 限界と整合性

Quint の Valid と Other は異なる正常な登録の代表で、窓数やアプリ ID の上限ではない。設定の失敗原因は同じ遷移になるので Invalid にまとめ、原因別の差は Gherkin と U4 で区別する。シナリオの edit は有効中も可能で、再度の enable は disable 後に可能。各形式の前提・結果に矛盾なし。複数 ID の同時登録、パス・型検査と実際の窓制御の連携は遷移モデルではなく U1〜U6 と S1 で扱う。有界結果は任意長の証明ではない。

全 35 要求と必須検証の対応を双方向に照合した。前提、操作順、観測時点、代替可能な既存試験、追加検証条件と合否条件に矛盾・未解決事項なし。新規の組み合わせ抽出はなく PICT は非適用。実装試験と実機確認は未実施。
