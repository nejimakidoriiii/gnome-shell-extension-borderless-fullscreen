# 専用ウィンドウの単一起動とボーダーレス全画面表示

[Issue 5](https://github.com/nejimakidoriiii/gnome-shell-extension-borderless-fullscreen/issues/5) updatedAt: `2026-12-30T03:08:00Z`。自由入力と設計確認を経た訂正後の要求・判断を利用者が承認し、別途公開を承認した後に新規作成された Issue。判断の根拠は承認済みの入力であり、取得した Issue は出所の記録。普通の窓に干渉しないため旧方式を廃止し、作業継続のため無効化で端末を閉じない。

[要求一覧](requirements.md)・[分類と理由](classification.yaml)・[必須検証](verification.md)・[組み合わせ](pict/display.pict)・[構造の境界検査](alloy/bounds.als)

公開後の追加指示により、利用者が検証方法と完了判定の更新を再承認した。Issue 本文と異なるのは実機確認を完了条件にしない点。製品要求・形式モデル・ケース選定は変更しない。[検証仕様](verification.md) の各 V 行から群別に必須自動試験、証拠、限界、実機での後続手順を参照する。B01〜B11 はテストダブルで判断を検査する。

Docker で静的検査、テストダブルによる単体試験、仮想 Wayland の GNOME Shell・Mutter・foot によるスモークテストが合格し、既知の要求違反がなく、結果と未確認範囲・残る手順を記録すれば開発・Goal を完了できる。実機未確認だけで失敗・保留とはせず、実機合格とも扱わない。今回の仕様更新では製品試験を実行していない。

ID|Gherkin|Quint|Alloy|Lean|判定
---|---|---|---|---|---
REQ-001|[001 その基準ディレクトリの設定を採用する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-002|[002 $HOME/.config 基準の設定を採用する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-003|[003 不正と判定する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-004|[004 不正と判定する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-005|[005 不正と判定する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-006|[006 旧方式で管理しない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-007|[007 警告する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-008|[008 新規起動しない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-009|[009 設定を上書きしない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-010|[010 シェルを介さず配列どおりに実行する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-011|[011 全画面・全ワークスペースを通じて管理する専用窓は最大一つ](gherkin/window.feature)|—|[Extension.managed](alloy/ownership.als)|—|範囲内で一致
REQ-012|[012 拡張は普通の窓数を制限しない](gherkin/window.feature)|—|[Ordinary](alloy/ownership.als)|—|範囲内で一致
REQ-013|[013 他窓の位置・サイズ・表示・一覧を直接変更しない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-014|[014 その窓を操作しない](gherkin/window.feature)|—|[Extension.managed](alloy/ownership.als)|—|範囲内で一致
REQ-015|[015 追加起動しない](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-016|[016 専用アプリを新規起動して Starting に入る](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-017|[017 Focused になる](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-018|[018 再起動せず状態を保つ](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-019|[019 Minimized になる](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-020|[020 同じ窓を前面の Focused に戻す](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-021|[021 同じ窓を Focused に復元する](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-022|[022 Idle に戻り次回の新規起動が可能になる](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-023|[023 Idle に戻り次回の新規起動が可能になる](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-024|[024 警告する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-025|[025 時間だけで再起動しない](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-026|[026 通知ごとにその時点の状態に従う](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-027|[027 次の入力先を GNOME に任せる](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-028|[028 押下時にポインターがある画面を表示先に選ぶ](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-029|[029 現在の窓の画面を保つ](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-030|[030 窓を追従移動しない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-031|[031 現在のワークスペースを変えない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-032|[032 画面と最小化の有無を保ち現在のワークスペースに追従する](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-033|[033 最小化も矩形変更もせず Blurred になる](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-034|[034 通常窓のままで最大化・GNOME 全画面化を使わない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-035|[035 装飾・タイトルバー・四辺の余白なしでパネル予約領域を含むモニター全域を覆う](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-036|[036 作業領域を変えない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-037|[037 設定ファイルを変更しない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-038|[038 背景透過を変更しない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-039|[039 端末セッションの全要素を維持する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-040|[040 その間は常に標準トップパネルの描画とマウス操作を停止する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-041|[041 パネルは反応しない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-042|[042 専用窓を操作できる](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-043|[043 標準トップパネルの描画とマウス操作を標準状態に保つか戻す](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-044|[044 三一覧のすべてで専用窓だけを除外する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-045|[045 三一覧で専用窓を除外しない](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-046|[046 端末を閉じない](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-047|[047 パネルと一覧を標準に戻す](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-048|[048 その窓を引き継ぐ](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-049|[049 新しいキーが直ちに使える](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-050|[050 変更した組は次の新規起動から使う](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-051|[051 操作を妨げず一時的なずれ・最大化・左右配置を許す](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-052|[052 移動後の画面で通常窓の全域表示に直す](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-053|[053 押下時の画面で通常窓の全域表示に直す](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-054|[054 GNOME が表示した画面で通常窓の全域表示に直す](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-055|[055 新しい寸法に合わせて全域に再配置する](gherkin/window.feature)|—|—|—|範囲内で一致
REQ-056|[056 現在の主画面を代替先にする](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-057|[057 主画面への代替を行わない](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-058|[058 画面接続を待つ](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-059|[059 現在の主画面を表示先にする](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致
REQ-060|[060 勝手に復元しない](gherkin/window.feature)|[step](quint/window.qnt)|—|—|範囲内で一致

## 必須検証と照合結果

各行の前提・操作は要求一覧の同じ ID。違反例を排除する期待結果を先に定め、G は展開後の意味、Q は状態・世代・画面に限った前後比較、A は所属と個数のみを照合した。検査条件・終了コードは下記の形式別記録を各行に適用する。

ID|必須検証|違反例|期待|実測（仕様のみ）
---|---|---|---|---
REQ-001|[V001・群C](verification.md)|HOME 側を採用|その基準ディレクトリの設定を採用する|G 一致
REQ-002|[V002・群C](verification.md)|相対パスを採用|$HOME/.config 基準の設定を採用する|G 一致
REQ-003|[V003・群C](verification.md)|欠落を許容|不正と判定する|G 一致
REQ-004|[V004・群C](verification.md)|文字列を実行|不正と判定する|G 一致
REQ-005|[V005・群C](verification.md)|ID なしで起動|不正と判定する|G 一致
REQ-006|[V006・群C](verification.md)|既存窓を取得|旧方式で管理しない|G 一致
REQ-007|[V007・群C](verification.md)|無言|警告する|G 一致
REQ-008|[V008・群C](verification.md)|起動を許可|新規起動しない|G 一致
REQ-009|[V009・群C](verification.md)|自動変換|設定を上書きしない|G 一致
REQ-010|[V010・群C](verification.md)|シェル経由|シェルを介さず配列どおりに実行する|G 一致
REQ-011|[V011・群O](verification.md)|各画面に一つ|全画面・全ワークスペースを通じて管理する専用窓は最大一つ|G 一致、A 期待通り
REQ-012|[V012・群O](verification.md)|三つ目を制限|拡張は普通の窓数を制限しない|G 一致、A 期待通り
REQ-013|[V013・群O](verification.md)|普通の窓を最小化|他窓の位置・サイズ・表示・一覧を直接変更しない|G 一致
REQ-014|[V014・群O](verification.md)|候補を管理|その窓を操作しない|G 一致、A 期待通り
REQ-015|[V015・群O](verification.md)|重複起動|追加起動しない|G 一致、Q 反例なし
REQ-016|[V016・群K](verification.md)|起動なし|専用アプリを新規起動して Starting に入る|G 一致、Q 反例なし
REQ-017|[V017・群K](verification.md)|背面に表示|Focused になる|G 一致、Q 反例なし
REQ-018|[V018・群K](verification.md)|再起動|再起動せず状態を保つ|G 一致、Q 反例なし
REQ-019|[V019・群K](verification.md)|表示を継続|Minimized になる|G 一致、Q 反例なし
REQ-020|[V020・群K](verification.md)|背面のまま|同じ窓を前面の Focused に戻す|G 一致、Q 反例なし
REQ-021|[V021・群K](verification.md)|別窓を作る|同じ窓を Focused に復元する|G 一致、Q 反例なし
REQ-022|[V022・群K](verification.md)|永久に起動待ち|Idle に戻り次回の新規起動が可能になる|G 一致、Q 反例なし
REQ-023|[V023・群K](verification.md)|終了窓を再利用|Idle に戻り次回の新規起動が可能になる|G 一致、Q 反例なし
REQ-024|[V024・群K](verification.md)|無警告|警告する|G 一致
REQ-025|[V025・群K](verification.md)|時間で再試行|時間だけで再起動しない|G 一致、Q 反例なし
REQ-026|[V026・群K](verification.md)|独自に反復|通知ごとにその時点の状態に従う|G 一致
REQ-027|[V027・群K](verification.md)|拡張が入力先を指定|次の入力先を GNOME に任せる|G 一致
REQ-028|[V028・群D](verification.md)|後の位置を使う|押下時にポインターがある画面を表示先に選ぶ|G 一致、Q 反例なし
REQ-029|[V029・群D](verification.md)|ポインター側へ移動|現在の窓の画面を保つ|G 一致、Q 反例なし
REQ-030|[V030・群D](verification.md)|追従する|窓を追従移動しない|G 一致
REQ-031|[V031・群D](verification.md)|元の場所に戻す|現在のワークスペースを変えない|G 一致
REQ-032|[V032・群D](verification.md)|元の場所に残す|画面と最小化の有無を保ち現在のワークスペースに追従する|G 一致、Q 反例なし
REQ-033|[V033・群D](verification.md)|自動最小化|最小化も矩形変更もせず Blurred になる|G 一致、Q 反例なし
REQ-034|[V034・群G](verification.md)|一時的に最大化|通常窓のままで最大化・GNOME 全画面化を使わない|G 一致
REQ-035|[V035・群G](verification.md)|上端が空く|装飾・タイトルバー・四辺の余白なしでパネル予約領域を含むモニター全域を覆う|G 一致
REQ-036|[V036・群G](verification.md)|予約を解除|作業領域を変えない|G 一致
REQ-037|[V037・群S](verification.md)|一時書換え|設定ファイルを変更しない|G 一致
REQ-038|[V038・群S](verification.md)|不透明化|背景透過を変更しない|G 一致
REQ-039|[V039・群S](verification.md)|ジョブ消失|端末セッションの全要素を維持する|G 一致
REQ-040|[V040・群P](verification.md)|初期表示時にパネルが反応|その間は常に標準トップパネルの描画とマウス操作を停止する|G 一致
REQ-041|[V041・群P](verification.md)|メニューが開く|パネルは反応しない|G 一致
REQ-042|[V042・群P](verification.md)|操作消失|専用窓を操作できる|G 一致
REQ-043|[V043・群P](verification.md)|Shell 操作中も抑止|標準トップパネルの描画とマウス操作を標準状態に保つか戻す|G 一致
REQ-044|[V044・群L](verification.md)|普通の foot も除外|三一覧のすべてで専用窓だけを除外する|G 一致
REQ-045|[V045・群L](verification.md)|除外が残る|三一覧で専用窓を除外しない|G 一致
REQ-046|[V046・群E](verification.md)|終了|端末を閉じない|G 一致、Q 反例なし
REQ-047|[V047・群E](verification.md)|抑止が残る|パネルと一覧を標準に戻す|G 一致
REQ-048|[V048・群E](verification.md)|別窓を作る|その窓を引き継ぐ|G 一致、Q 反例なし
REQ-049|[V049・群E](verification.md)|旧キーだけ有効|新しいキーが直ちに使える|G 一致
REQ-050|[V050・群E](verification.md)|既存窓を差し替える|変更した組は次の新規起動から使う|G 一致
REQ-051|[V051・群M](verification.md)|強制的に即時補正|操作を妨げず一時的なずれ・最大化・左右配置を許す|G 一致
REQ-052|[V052・群M](verification.md)|管理解除|移動後の画面で通常窓の全域表示に直す|G 一致
REQ-053|[V053・群M](verification.md)|手動サイズを保持|押下時の画面で通常窓の全域表示に直す|G 一致
REQ-054|[V054・群M](verification.md)|ポインター側に移す|GNOME が表示した画面で通常窓の全域表示に直す|G 一致
REQ-055|[V055・群T](verification.md)|制御停止|新しい寸法に合わせて全域に再配置する|G 一致
REQ-056|[V056・群T](verification.md)|消えた画面を使用|現在の主画面を代替先にする|G 一致、Q 反例なし
REQ-057|[V057・群T](verification.md)|主画面へ移動|主画面への代替を行わない|G 一致、Q 反例なし
REQ-058|[V058・群T](verification.md)|存在しない画面に配置|画面接続を待つ|G 一致、Q 反例なし
REQ-059|[V059・群T](verification.md)|待ち続ける|現在の主画面を表示先にする|G 一致、Q 反例なし
REQ-060|[V060・群T](verification.md)|自動復元|勝手に復元しない|G 一致、Q 反例なし

## 既存の形式検査・ケース生成の範囲と再現

以下は更新前の `2f054df08e8235035edf95ce72a79ecb7da94891` に記録された結果。今回の更新では Docker を実行せず、要求・形式仕様・PICT モデルの同一性、分類値、全60件の対応、記載済みの組み合わせとペア網羅を再確認した。過去の形式検査やケース生成は実装試験の合格証拠にはならない。

ルートから実行。VERIFIER_DIR は scripts/verify.sh を含むディレクトリ。以下は各コマンド終了コード 0。

```sh
bash "$VERIFIER_DIR/scripts/verify.sh" gherkin parse specs/5/gherkin/window.feature
bash "$VERIFIER_DIR/scripts/verify.sh" quint typecheck specs/5/quint/window.qnt
bash "$VERIFIER_DIR/scripts/verify.sh" quint run specs/5/quint/window.qnt --invariant=valid --witnesses pressed raised repeated resumed attached --max-steps=8 --max-samples=5000 --seed=0xd4fe2067f09efb28 --backend=rust
bash "$VERIFIER_DIR/scripts/verify.sh" quint verify specs/5/quint/window.qnt --invariant=valid --max-steps=5
bash "$VERIFIER_DIR/scripts/verify.sh" quint verify specs/5/quint/window.qnt --invariant=transitions --max-steps=5
for f in specs/5/alloy/ownership.als specs/5/alloy/bounds.als; do
  bash "$VERIFIER_DIR/scripts/verify.sh" alloy commands "$f"
  bash "$VERIFIER_DIR/scripts/verify.sh" alloy exec "$f" -c '*'
done
bash "$VERIFIER_DIR/scripts/verify.sh" pict generate specs/5/pict/display.pict
```

- G：構文解析成功、60定義から109例。展開した前提・操作の各分岐と期待結果を照合し反転・未知 ID なし。ステップ定義による受入テスト未実行。
- Q：型検査成功。シミュレーションは 出力された seed が 0xd4fe2067f0a03398 で、違反なし。復元23、前面化16、起動中再押下2035、再有効化203、再接続920の実行例。Idle→key→appear→最小化または blur→操作→次の操作まで5遷移。失敗・終了からの再起動、無効化と再有効化、画面ゼロと再接続にも到達可能。valid と、before に直前値を記録して世代変更・状態・画面を比較する transitions を別々に検査し反例なし。無効化中・画面なし期間は再開事象に絞り、時間は delay、存在不明の押下は unknown、追従先は desk で表す。全履歴の証明ではなく、実際の矩形、描画、端末内容、並行通知は実装検証で扱う。
- A：全コマンドで Window は厳密に6。列挙名と JSON の solution 有無を照合。REQ-011 は zero・single が SAT、multiple が UNSAT。REQ-012 は coexist（普通3、管理1、未確認あり）、allOrdinary、noOrdinary が SAT。REQ-014 は mistaken が UNSAT（型の排他性による交差なしの警告は想定どおり）。すべて期待と一致。run のみで assert なし。普通窓の無制限性を有限例だけでは証明しない。
- REQ-010〜013 の例は適用範囲を限定しない。Alloy の所属と上限は画面や普通窓の数から独立する。REQ-020 の Blurred は遮蔽を条件にせず、REQ-028 の Primary は単画面を含む。REQ-040・043 は主画面かつ実入力中とその補集合を初期表示・再取得時も区別する。REQ-051 の下方向は最大化解除も含む。共通の5状態に終端はなく、キーの実行条件と結果、管理0または1と通常窓の共存に矛盾なし。実窓の同一性は世代だけでなく実装試験で識別子を比較する。全60 ID と V 行を双方向照合し、各群の操作順・観測時点・期待値、代表値、追加条件、既存試験の非代替、完了条件を確認した。
- PICT：診断なし。4列の全40割当てと生成11行の値を比較し、成立可能な42ペアすべてを網羅、禁止行なし。ケース生成のみ。製品試験・実機確認は全件未実施。
