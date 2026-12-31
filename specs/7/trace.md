# Issue 7 の要求と検証

[Issue #7](https://github.com/nejimakidoriiii/gnome-shell-extension-borderless-fullscreen/issues/7) の updatedAt は `2026-12-30T16:24:53Z`。利用者が共有理解を承認後、別途作成を承認した登録先である。要求・判断の根拠は登録前に承認された目的、対象、追加決定、制約、受入条件であり、Issue から新しい判断は追加していない。

[要求一覧](requirements.md)・[分類と根拠](classification.yaml)・[実装の必須検証](verification.md)・[キーの組み合わせ](pict/keys.pict)

## 対応と照合結果

各行は仕様の対応と期待値。REQ-002・REQ-006 の境界は後続承認 `17179219-fc49-4a05-8f69-7c1086d66fc6` に従う。その他の行の「一致」は下記の旧仕様作成時の照合を指し、製品の合否ではない。

|REQ-ID|Gherkin|Quint|Alloy|Lean|例・期待値と照合結果|
|---|---|---|---|---|---|
|REQ-001|[同一IDの共存](gherkin/window.feature)|—|[managedOnly](alloy/scope.als)|—|同じIDでも管理外を巻き込まず、対象漏れなし。一致|
|REQ-002|[一覧からの除外](gherkin/window.feature)|[step、policy](quint/window.qnt)|—|—|起動時の判別前のみ表示・選択を許容。判別と除外は同時で、既存の五一覧も含め復元まで除外が続く|
|REQ-003|[同一IDの共存](gherkin/window.feature)|—|—|—|共存時も通常窓を表示・選択可能。一致|
|REQ-004|[固定登録](gherkin/window.feature)|—|—|—|専用起動で固定解除なし。一致|
|REQ-005|[標準復帰](gherkin/window.feature)|[step、policy、controls](quint/window.qnt)|—|—|無効化後は除外も五操作抑止も残らない。一致|
|REQ-006|[引継ぎ](gherkin/window.feature)|[step、policy、controls](quint/window.qnt)|—|—|再有効化時から判別済みの同じ窓を猶予なく除外し、入力時に再遮断|
|REQ-007|[五操作の遮断](gherkin/window.feature)|[step、controls](quint/window.qnt)|—|—|標準・変更後とも操作で矩形や最大化・配置が変わらない。一致|
|REQ-008|[五操作の遮断](gherkin/window.feature)|—|—|—|変更後も押下がアプリに届かない。一致|
|REQ-009|[五操作の遮断](gherkin/window.feature)|—|—|—|foot の端末入力なし。一致|
|REQ-010|[別機能](gherkin/window.feature)|—|—|—|別機能の Super＋左は動作。一致|
|REQ-011|[専用最小化](gherkin/window.feature)|[step、cycle](quint/window.qnt)|—|—|Focused から専用キーで同じ窓を最小化。一致|
|REQ-012|[専用復元](gherkin/window.feature)|[step、cycle](quint/window.qnt)|—|—|Minimized から専用キーで同じ窓を再表示。一致|
|REQ-013|[防げる最小化](gherkin/window.feature)|—|—|—|抑止可能な他経路では最小化しない。一致|
|REQ-014|[残る操作](gherkin/window.feature)|—|—|—|残存時に操作と理由の両方を報告。一致|
|REQ-015|[標準復元](gherkin/window.feature)|—|—|—|外部復元で GNOME の表示先を尊重。一致|
|REQ-016|[入力先変更](gherkin/window.feature)|—|—|—|通常窓に移ると入力・パネルが戻り配置不変。一致|
|REQ-017|[記録廃止](gherkin/window.feature)|—|—|—|削除後の試験でも再作成なし。一致|
|REQ-018|[記録廃止](gherkin/window.feature)|—|—|—|記録への参照・依存なしで検証可能。一致|
|REQ-019|[記録廃止](gherkin/window.feature)|—|—|—|削除後も手順と仕様別文書が残る。一致|
|REQ-020|[結果報告](gherkin/window.feature)|—|—|—|TAKT 報告から結果と限界を確認可能。一致|

## [必須検証](verification.md) への対応

|REQ-ID|ケース|
|---|---|
|REQ-001|L1、K1〜K9|
|REQ-002|L1、L2、M1|
|REQ-003|L1|
|REQ-004|L1|
|REQ-005|L2、K4〜K6、K9|
|REQ-006|L2、再開後の K3・K7|
|REQ-007|L2、K3・K7|
|REQ-008|K3・K7|
|REQ-009|K3・K7|
|REQ-010|K1・K4|
|REQ-011|L1|
|REQ-012|L1|
|REQ-013|M1|
|REQ-014|M1|
|REQ-015|M1|
|REQ-016|R1、K2・K8|
|REQ-017|D1|
|REQ-018|D1|
|REQ-019|D1|
|REQ-020|D1|

## 更新後の形式仕様の検査

Gherkin では五一覧の各例に判別前の許容と判別後の禁止を適用する。Quint は判別前に表示あり・なしの両方を許し、判別と除外を同一遷移にする。再有効化では判別済みの状態を維持する。結果と限界は TAKT の作業報告に記録する。実フレーム・選択確定・実入力配送の検証は [必須検証](verification.md) で行い、形式検査で代替しない。

## 旧仕様作成時の検査記録

`VERIFIER_DIR` は `scripts/verify.sh` を含むディレクトリ。ルートで以下を実行。最終版は各行とも終了コード 0。

```sh
bash "$VERIFIER_DIR/scripts/verify.sh" gherkin parse specs/7/gherkin/window.feature
bash "$VERIFIER_DIR/scripts/verify.sh" quint typecheck specs/7/quint/window.qnt
bash "$VERIFIER_DIR/scripts/verify.sh" quint run specs/7/quint/window.qnt --invariant=safe --witnesses restored blocked changed resumed blurred --max-steps=8 --max-samples=5000 --seed=0x71
bash "$VERIFIER_DIR/scripts/verify.sh" quint verify specs/7/quint/window.qnt --invariant=safe --max-steps=8
bash "$VERIFIER_DIR/scripts/verify.sh" alloy commands specs/7/alloy/scope.als
bash "$VERIFIER_DIR/scripts/verify.sh" alloy exec specs/7/alloy/scope.als -c '*'
bash "$VERIFIER_DIR/scripts/verify.sh" pict generate specs/7/pict/keys.pict
```

- `gherkin-scenario-writing`：REQ-001〜020。構文解析成功、通常13件、一覧5件、キー11件の計29件。各一覧名と割り当てが操作本文に展開された。REQ-007・REQ-008・REQ-009 は標準五操作の六割り当て（最大化解除の Super＋下と Alt＋F5 は別例、最大化切替は Alt＋F10）と変更後の五操作を照合した。上表の意味照合と構文検査は別。ステップ定義による受入テスト未実行。
- `quint-modeling`：型検査成功。初期 Starting から表示、最小化開始・完了、無効化・再開、復元開始・完了、五操作まで8遷移。5000列で restored 729、blocked 1656、changed 733、resumed 1771、blurred 2787 列を確認。各前提の到達例あり。シミュレーション・深さ8の有界検証とも safe に違反なし。
  - REQ-002、REQ-005、REQ-006：policy は全状態の除外と有効状態が対応し、toggle で有効状態だけが反転して窓の段階を保つことを検査。過渡状態での除外漏れ・無効時の除外残り・再開漏れなし。
  - REQ-005、REQ-006、REQ-007：controls は five の直前が Focused で、変更が起こる標準操作を対照に、直前有効なら changed が偽、無効なら真であることを検査。逆転なし。
  - REQ-011、REQ-012：cycle は key 直前の有効状態と段階を before、wasEnabled で記録し、Focused→Minimizing、Minimized→Restoring の取り違えおよび finish 後の到達先違反を検査。反例なし。ガードと別の式で前後を比較し、完了通知の発生自体は仮定する。
  - 任意の一つの Dedicated を固定し、五一覧の除外と五操作による変更を各一つの真偽値に抽象化。切替は安定状態、専用キーは最小化・復元の二経路を対象とする。Blurred からの前面化、実フレーム、キー配送、競合する通知順や無限列の証明は含まない。
- `alloy6`：REQ-001。Enabled 時、Window 3、AppId 2 を固定。commands と結果 JSON の全3名が一致。sharedId（同一 ID の対象と対象外の共存）は期待 SAT・実測 SAT、missed（対象漏れ）と leaked（対象外の混入）は各期待 UNSAT・実測 UNSAT。ID の個数や窓数の製品制限ではない。
- `design-testing-strategy` で全20件の観測時点、期待値、既存試験の代替範囲、追加条件を照合。`pict-test-designer` はキー判定に使用。制約なし、3列の直積12通りと生成6行を独立比較し、全16ペア一致、禁止行・欠落・診断なし。K7〜K9 と順序検査は別途指定。生成は実装試験ではない。

専用窓と通常窓を区別し、最小化を終端とせず復元可能とする点、操作前提、語彙、結果に形式間の矛盾なし。

旧仕様 `specs/5/requirements.md` の第45項（復元時に除外しない）は本変更の REQ-002 が置き換える。旧仕様の `REQ-051` のうち Super＋矢印で五操作を許容した部分は、本変更の REQ-007〜REQ-009 が置き換える。手動移動・サイズ変更は従来どおり妨げず、別機能の Super＋矢印も REQ-010 に従い維持する。旧試験の掲載期待や五操作を許容する期待は流用しない。

登録前のコンテナ調査は標準四方向・変更後五操作と通常処理復帰の参考である。標準六割り当ては Debian 13 コンテナの `gsettings` 実測に基づく検証条件であり、割り当ての確認は遮断成功の証拠ではない。旧仕様作成時には拡張への組み込みや過渡表示を含む実装試験は未実施だった。今回の実装試験結果は TAKT の作業報告に記録する。
