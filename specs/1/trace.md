# Borderless Fullscreen：要求から検証まで

[Issue #1](https://github.com/nejimakidoriiii/gnome-shell-extension-borderless-fullscreen/issues/1)（updatedAt: `2026-12-29T01:21:34Z`）は承認後に新規作成した公開記録。要求の根拠は利用者指定の要求書 R1〜R6 と、仕様化前に利用者が承認した対象選択、配置、制御終了、検証範囲の判断である。公開先と内容は別途承認済み。Issue から独自の要件を追加していない。

[確定要求と用語](requirements.md)・[形式の選定根拠](classification.yaml)・[検証仕様（第2版）](verification.md)・[組合せモデル](pict/selection.pict)

## 対応表

各行の期待値は要求から決めたもの。G は展開後の通し番号、Q は下記の有界検査、A は下記の解探索。各行とも選択した形式で期待値と一致した。最後の列は製品の検証ケースへの参照であり、合格を示さない。ケースごとの必須自動・追加自動・後続実機の範囲と要求別の記録項目は[検証仕様](verification.md)を参照する。

|REQ-ID|Gherkin|Quint|Alloy|Lean 4|例と期待値（逆の結果は違反）|[検証ケース](verification.md)|
|---|---|---|---|---|---|---|
|REQ-001|[登録で選ぶ](gherkin/panel.feature)|—|[defaults](alloy/selection.als)|—|G1–2 初期は foot のみ|V1、P01〜P11|
|REQ-002|[登録で選ぶ](gherkin/panel.feature)|—|[registered](alloy/selection.als)|—|G5–6 二名とも選べる|V1|
|REQ-003|[登録で選ぶ](gherkin/panel.feature)|—|[candidates](alloy/selection.als)|—|G3 空なら候補なし|V1|
|REQ-004|[登録で選ぶ](gherkin/panel.feature)|—|[registered](alloy/selection.als)|—|G4 二重登録でも単独と同じ|V1|
|REQ-005|[登録変更を保留する](gherkin/panel.feature)・[再有効化で読み直す](gherkin/panel.feature)|[safe](quint/panel.qnt)|—|—|G7–8 空への編集だけで解除せず再有効化で解除|V1|
|REQ-006|[設定画面の範囲](gherkin/panel.feature)|—|—|—|G9 専用画面なし|V1|
|REQ-007|[入力先だけを移す](gherkin/panel.feature)・[登録で選ぶ](gherkin/panel.feature)|—|[candidates](alloy/selection.als)|—|G2,24 未登録なら最大化でも標準|V1、V5、P01〜P11|
|REQ-008|[初期配置から外す](gherkin/panel.feature)・[入力先だけを移す](gherkin/panel.feature)|—|[candidates](alloy/selection.als)|—|G10,25 副画面は変更せず標準|V2、V5、P01〜P11|
|REQ-009|[初期配置から外す](gherkin/panel.feature)|—|[candidates](alloy/selection.als)|—|G11–13 全画面・左右分割を保持|V2、P01〜P11|
|REQ-010|[主画面を覆う](gherkin/panel.feature)・[再有効化で読み直す](gherkin/panel.feature)|[enable](quint/panel.qnt)|—|—|G8,14–15 既存を現在の登録で判定|V1、V2、V7、V8、P01〜P11|
|REQ-011|[主画面を覆う](gherkin/panel.feature)|[launch](quint/panel.qnt)|—|—|G16–17 新規候補も配置|V2、V6、P01〜P11|
|REQ-012|[主画面を覆う](gherkin/panel.feature)|[safe](quint/panel.qnt)|—|—|G15,17 最大化は解除|V2、P01〜P11|
|REQ-013|[主画面を覆う](gherkin/panel.feature)|—|—|—|G14–17 全域を使い上端に空白・タイトルなし|V2、V3|
|REQ-014|[上端を操作する](gherkin/panel.feature)|—|—|—|G18 端末が上端クリックを受信|V3|
|REQ-015|[主画面を覆う](gherkin/panel.feature)|—|—|—|G14–17 100%・125%とも実画面に一致|V2、V3|
|REQ-016|[背景だけが透ける](gherkin/panel.feature)|—|—|—|G19 上端にも指定の透過|V3|
|REQ-017|[背景だけが透ける](gherkin/panel.feature)|—|—|—|G19 文字を一律に透過しない|V3|
|REQ-018|[背景だけが透ける](gherkin/panel.feature)|—|—|—|G19 画像代用でなく背後の動きが見える|V3|
|REQ-019|[必要な設定を読む](gherkin/panel.feature)|—|—|—|G20 確認済みの必要設定が読める|V4|
|REQ-020|[設定を保護する](gherkin/panel.feature)|—|—|—|G21 拡張による書換なし|V4|
|REQ-021|[入力先だけを移す](gherkin/panel.feature)・[背後で開く](gherkin/panel.feature)|[hidden](quint/panel.qnt)|—|—|G22–27 対象入力時だけ隠し背後起動では隠さない|V5、V6、V7、P01〜P11|
|REQ-022|[入力先だけを移す](gherkin/panel.feature)|[safe](quint/panel.qnt)|—|—|G22 非表示時に作業領域を広げない|V2、V5|
|REQ-023|[入力先だけを移す](gherkin/panel.feature)|[safe](quint/panel.qnt)|—|—|G22–26 作業領域に途中の差もなし|V5|
|REQ-024|[入力先だけを移す](gherkin/panel.feature)|[safe](quint/panel.qnt)|—|—|G22–26 A・B・他の矩形に途中の差もなし|V5|
|REQ-025|[入力先だけを移す](gherkin/panel.feature)|[safe](quint/panel.qnt)|—|—|G22–26 各端末の行列数に途中の差もなし|V5|
|REQ-026|[標準に戻す](gherkin/panel.feature)・[入力先だけを移す](gherkin/panel.feature)|[hidden](quint/panel.qnt)|—|—|G24–26,28 対象外・入力先なしなら標準、強制表示なし|V5、V6|
|REQ-027|[標準に戻す](gherkin/panel.feature)|[hidden](quint/panel.qnt)|—|—|G29 最後を閉じれば標準|V6|
|REQ-028|[手動操作を優先する](gherkin/panel.feature)|[safe](quint/panel.qnt)|—|—|G32–35 手動変更後の再入力で再適用しない|V7|
|REQ-029|[画面変更後は停止する](gherkin/panel.feature)|[safe](quint/panel.qnt)|—|—|G36–39 四種の変更後は新規も再開まで対象外|V8|
|REQ-030|[標準に戻す](gherkin/panel.feature)・[画面変更後は停止する](gherkin/panel.feature)|[hidden](quint/panel.qnt)|—|—|G30–31,36–39 停止・無効化で標準|V8|
|REQ-031|[元の配置を復元しない](gherkin/panel.feature)|[safe](quint/panel.qnt)|—|—|G40 無効化で矩形も最大化解除も保持|V8|

## 再検査と結果

リポジトリルートから実行。`VERIFIER_DIR` は `scripts/verify.sh` を含むディレクトリ。以下の各コマンドの終了コードは 0。

```sh
bash "$VERIFIER_DIR/scripts/verify.sh" gherkin parse specs/1/gherkin/panel.feature
bash "$VERIFIER_DIR/scripts/verify.sh" quint typecheck specs/1/quint/panel.qnt
bash "$VERIFIER_DIR/scripts/verify.sh" quint run specs/1/quint/panel.qnt --invariant=safe --max-steps=6 --witnesses='s.targets.size() == 2' 's.focus == "X"' 'event == "manual"' 'not(s.enabled)' 'not(s.pending)' 's.opened == Set()' 'not(s.registered)'
bash "$VERIFIER_DIR/scripts/verify.sh" quint verify specs/1/quint/panel.qnt --invariant=safe --max-steps=6
bash "$VERIFIER_DIR/scripts/verify.sh" alloy commands specs/1/alloy/selection.als
bash "$VERIFIER_DIR/scripts/verify.sh" alloy exec specs/1/alloy/selection.als -c '*'
bash "$VERIFIER_DIR/scripts/verify.sh" pict generate specs/1/pict/selection.pict
```

**G**：構文解析成功。Examples 展開後の40件の前提・操作・結果を表の期待値と照合し一致。タグはシナリオ単位で、各行が扱う条件は上表の番号で区別した。固定値の有無や画像による代用は観察例だけでは判別しきれず V2・V3 で実装も確認する。ステップ定義による受入テスト未実行。

**Q**：型検査成功。10,000 列で違反なし。上記順に二対象、対象外入力、手動操作、停止、変更保留の空登録、全終了、空登録反映をそれぞれ 2742、2536、2819、7201、7368、3752、2879 列で観測。初期 A に対し B 起動→B 入力→B 手動操作→A 入力→B 再入力→再有効化までを含める深さ6で、`init` と `step` の有界検査は反例なし。

`before` は各分岐の直前の実状態を保存する。`safe` は更新処理と別に、編集前の登録を有効化以外で変更すること、停止中や手動除外中の再選択、開いている同一端末の再起動、対象外への手動除外処理、閉じていた端末の終了処理、入力だけによる作業領域・矩形・行列数の変化を遷移前後で検査した。`enable` は変更後の登録と既存端末、`launch` は操作前の制御と登録で判定し、最大化のままの対象はない。`hidden` は対象集合への入力時のみ真。最後の終了と停止時は偽で、停止前の配置を保持した。

Q の A・B は主画面の foot、X は非対象、none は入力先なし。登録は foot の所属有無、手動操作は最大化、停止・無効化・画面変更は stop、再有効化は enable で代表する。矩形と行列数は値の同一性だけを扱う記号で、初期配置の実寸ではない。入力の一遷移内部の描画・通知順、別倍率での透過や入力領域、複数名と履歴の全組合せはモデル外。V1〜V8 で補う。深さを超える保証はない。

**A**：列挙した12件の run と実行結果の解の有無を名前で照合。既定の検査範囲は各集合最大3、例外は下記。各欄の期待と実測は同一。

|REQ-ID|SAT を期待し解あり|UNSAT を期待し解なし|
|---|---|---|
|REQ-001|defaultFoot|missingDefault、extraDefault|
|REQ-002|twoNames|登録上限は指定なし|
|REQ-003|emptyNames|emptyLeak|
|REQ-004|duplicates（登録行ちょうど2）|duplicateMismatch（登録行2、窓3を固定）|
|REQ-007|defaultFoot|foreignApp|
|REQ-008|mixed（最大5、主画面で五状態が実在）|secondary|
|REQ-009|mixed（同上、通常・最大化だけ候補）|preserved|

登録行 Entry と名前 App を区別し、空・一名・複数・重複を許す。候補 candidates は初期判定だけで、手動除外済みの対象集合とは異なる。所属と表示の組合せを調べ、検査個数を製品上限としない。assert はない。

**PICT と初版の照合記録**：選択条件の交互作用に PICT を使用。制約なしの直積40通りから独立に求めた因子ペア42種と、出力4列11行からのペア集合が一致。未知の水準・禁止行・欠落なし。初版では要求と検証の ID が双方向に31件一致し、定義、リンク、入力先と標準の意味、選択条件、手動除外と再開、登録件数、代表値、追加条件、当時の完了条件に矛盾なしと記録した。停止は終端ではない。一般証明の指定はなく Lean は非適用。製品試験は未実施で、実機版・上端の操作・透過・遷移途中の実測は未確認。

**第2版の判定**：P01〜P11 の全行を必須の Shell ダブル検査とし、V1〜V8 で境界・履歴・実環境の条件を補う。V5 の REQ-023〜025 は、実 Shell・Mutter・foot を使う必須結合で入力切替途中を含む履歴を検査する。上記の形式検査・生成結果は、これらの製品検査の合格を示さない。開発完了条件と、未実施の実機確認を `humanChecks` に引き継ぐ条件は[検証仕様](verification.md)を正とする。
