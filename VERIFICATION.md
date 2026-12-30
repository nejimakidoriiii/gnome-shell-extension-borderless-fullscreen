# 検証結果と後続実機手順

## Issue #5 のレビュー修正：引用された空の専用ID

- V005・V007〜009（`TEST-NEW-tests-dedicated-window-L348`）：単体試験 `validates the effective foot app ID: quoted empty override replaces matching ID` で、設定ID `dedicated` と `["foot","--app-id=dedicated","-o","app-id=\"\""]` を指定して有効化し、F1を押下した。引用解除後の空文字を無視すると先行IDで起動する条件で、警告あり、起動0件、読込み以外の設定操作0件、設定バイト不変を確認した。本番実装は変更していない。
- 仕様版 `58f0a7be2b84868df81654ed5765ebbddc0a4079`。`make docker-build` と続く `make docker-test` はともに終了0。イメージ `sha256:f3a922a91d6d6666e0907477b6c6ef661f29c3eb646fd02d44831c1864a6351d`。Debian 13、GNOME Shell・Mutter 48.7、foot 1.21.0。静的・型・構文、Node 144件、Python 1件、B01〜B11、隔離仮想Wayland統合が成功した。証拠は `fix4-docker-build.log`、`fix4-docker-test.log`、`fix4-unit.log`。空文字の追加条件の証拠は単体試験であり、仮想環境や実機で同じ条件を試した結果ではない。

## Issue #5 のレビュー修正：foot の実効ID

- 仕様版は `58f0a7be2b84868df81654ed5765ebbddc0a4079`。`make docker-build` → `make docker-test` はともに終了0。イメージ `sha256:587191268875b296b0aca9520ebc096a94035b85a220510cd975fa362f3d435d`、Debian 13、GNOME Shell・Mutter 48.7、foot 1.21.0。静的・型・構文、Node 143件、Python 1件、B01〜B11、仮想 Wayland 統合が成功（`fix3-docker-build.log`、`fix3-docker-test.log`）。
- V005/V007–010/V016 単体：`validates the effective foot app ID` の26条件。修正前は11件失敗し、上書きだけの有効な設定の誤拒否と、後続上書きで不一致になった設定の誤起動を検出（`fix3-before-unit.log`）。修正後は全26条件が成功。短・長の分離／結合、指定順の逆転、複数上書き、引用符・空白・エスケープ、別用途の値、オプション解析終了後を比較。受理時は元の配列で起動1件、拒否時は警告・起動0件・書込み0件。既存の直接指定と別アプリの先頭位置引数も回帰確認。
- V005/V009/V010/V016 仮想 Wayland：`foot_id_overrides` で上書きのみ、直接指定が最後、上書きが最後で一致する3条件をF1から実行。押下前は対象の窓・子プロセスなし。通知直後と安定後を記録し、元の実引数、起動1件、実窓のID `borderless-test-dedicated`、通常窓の矩形 `[0,0,1280,800]` と入力先を照合。窓識別子は条件順に5・7・9で、各窓を最小化して同じ窓を復元・終了した。設定バイトは不変。
- V005/V007–009 仮想 Wayland：`rejected_settings` の `override-mismatch` では `--app-id=borderless-test-dedicated -o app-id=other` を拒否。F1は普通端末へ届き、該当子プロセスなし、普通窓の集合は操作前後ともID 1のみ、警告あり、設定バイト不変。直接指定と上書きの順序だけを変えた事前調査では、footの実窓IDは順に `dedicated` と `other`。これらは仮想環境の観測であり、実機の入力・画面確認は行っていない。

## Issue #5 のレビュー修正の検証

- 最終修正版: `make docker-build` → `make docker-test` はともに終了 0。イメージ `sha256:2649133c4ee84f81c0f913b9d56a82f49b8972d0d41e86938491af40e800cfc4`。Debian 13、GNOME Shell 48.7、Mutter 48.7、foot 1.21.0。静的・型・構文検査、Node 117件、Python 1件、隔離仮想 Wayland 統合が成功。証拠は `fix2-docker-build.log`、`fix2-docker-test.log`。
- V028/V057: `preserves the press-time output` は初回 D-Bus 応答の到着時点、内容（旧・新構成）、窓出現順、切断対象を制御する7条件。修正前は4条件で誤配置、対照3条件は成功（`fix2-before-unit.log`）。修正後は全7条件が成功。押下先 DP-2 が残る5条件では論理番号1→0、配置履歴1件、最終矩形 `[1600,0,1536,960]`。DP-2 自体を切断した2条件では HDMI-1、論理番号1、矩形 `[3136,0,1600,1000]`。いずれも入力先は専用窓、起動1件。表示済みの Focused・Blurred でも残存先再配置後の入力先を維持した。
- V056/V058–060: 対象消失・全消失を Starting・Focused・Blurred で別々に試験。全消失時は配置を待ち、同じ窓または同じ起動要求を現在の主画面へ配置した。最小化中は構成変更で復元なし。出力名が未確認で構成が変わった場合も、主画面への代替・入力先指定・重複起動はなかった。未識別の出力の同一性は推定しない。
- 同期 API: `displayIdentification` は仮想 Wayland で `peek_stage_views()` の `Meta-0 → 0` と D-Bus の同じ対応を観測した。3台の仮想出力を使った別の調査では `Meta-0` を一時構成から除外し、`monitors-changed` 通知内で `Meta-1: 1→0`、`Meta-2: 2→1` を観測（`fix2-stage-probe.log`）。物理出力の切断は未実施。
- V005/V031: 先頭位置引数の一致・欠落・不一致、foot の既存形式と拒否条件を最終版で回帰確認した。仮想 Wayland の別クライアントで位置引数と実窓のIDを確認。WS1 の Idle 初回押下では通知前・直後・表示安定後がすべて1で起動1件。B01〜B11 もすべて成功した。

### 前回の修正と再現記録

- `make docker-build` と同イメージでの `make docker-test` はともに終了 0。イメージは `sha256:a5edff73b1480403e95ec7084e39ce5b570c01bceefdf326f81e3bf7a98f5646`。Debian 13、GNOME Shell 48.7-0+deb13u2、Mutter 48.7-0+deb13u1、foot 1.21.0-2。静的・型・構文検査、Node 108件、Python 1件、仮想 Wayland 統合が成功。実行ログは `fix-docker-build.log` と `fix-docker-test.log`。
- V005: `tests/dedicated-window.test.mjs` の `validates a … leading positional app ID` で、一致する先頭位置引数は配列どおり1回起動し、欠落・不一致は警告・起動0・設定バイト不変。foot のオプション形式と不正入力の判定は維持。`tests/shell-cases.py` の `changed_command` は実プロセス引数 `["/usr/bin/python3","/opt/borderless-fullscreen/tests/test-window.py","org.example.BorderlessTest"]` と、起動・復元時の窓ID 4、アプリID `org.example.BorderlessTest`、矩形 `[0,0,1280,800]` を記録。`dedicated_only` は既存オプション形式を継続して検証。
- V031: `tests/dedicated-window.test.mjs` の `keeps workspace 1 when the first key notification starts a dedicated window` で、Idle の初回通知前、通知直後、所有確認済み窓の表示安定後の現在ワークスペースがいずれも1。起動1件と同じ窓への入力先指定を確認。
- V028/V057 の初回画面識別競合は未解消。3画面で押下先を DP-2、主画面を HDMI-1 とした切り分けでは、初回応答が押下前なら DP-1 切断後も DP-2 に配置した。押下・切断後に初回応答を受けた場合は、応答が旧・新いずれの構成を含んでも、窓出現が応答の前・後いずれでも HDMI-1 に配置した。DP-2 自体を切断した対照では HDMI-1 に配置した。通常の Docker 試験の成功は、この競合が解消された証拠ではない。

## Issue #5 の実行結果

- 仕様版: `58f0a7be2b84868df81654ed5765ebbddc0a4079` の `specs/5`。対象は同コミットに今回の作業差分を適用した版。
- `make docker-build </dev/null` は終了 0。イメージは `sha256:c06f7c307de48bab18d5af70530fe764e769fe6ba5ed519266d475bc1e97ebc7`。
- 同イメージの `make docker-test </dev/null` は終了 0。`check`、Node 101 件、Python 1 件、仮想 Wayland の統合試験が成功。Debian 13、GNOME Shell 48.7-0+deb13u2、Mutter 48.7-0+deb13u1、foot 1.21.0-2 を使用。
- 単体は論理座標と GNOME API ダブルの副作用を比較した。統合は非 root、一時 HOME、隔離 D-Bus、ネットワークなし、単一 1280×800 仮想画面で実施した。ビルド・実行の証拠は作業ログ `implement-docker-build.log` と `implement-docker-test.log`。後者には試験名と、以下の V 番号を持つ JSON 観測記録が出る。

### 要求・条件と証拠

V 番号は同番号の REQ に対応する。単体の欄は `tests/dedicated-window.test.mjs`、仮想の欄は `tests/shell-cases.py` と試験ログを参照する。V034 の直接配置とパネル状態復元には `tests/modules.test.mjs` も使用した。

| V 番号 | 条件・観測結果と判定 | 証拠 |
|---|---|---|
| V001–002 | 絶対パスと未指定・空・相対を別試行。選択した設定のキーだけで対応する引数が渡った | `launches using the selected config` |
| V003–005 | 3鍵の単独欠落、非配列・空・非文字列、ID 指定なし・不一致・上書き・タイトル・終端後を拒否。長短・分離結合の有効引数を保持 | `warns and does not start or rewrite settings`、`passes the app ID option` |
| V006–009 | 旧登録だけ、破損 JSON、実際の F1 登録競合を別試行。警告あり、起動0、普通窓ID・矩形・属性と設定バイトに変化なし | `rejected_settings` |
| V010 | 単純・空白とリテラル引数を配列比較。仮想 Wayland で Shell の直接の子プロセスを特定し、`$HOME` を含む `cmdline` を設定と一致確認 | `executes the dedicated app directly`、`dedicated_foot` |
| V011–014 | 単画面・複数画面・複数WSで同一窓、普通窓0→3、同種・異種・共存を比較。同じIDでも未所有、所有していても別IDなら操作なし。仮想の普通窓ID 1 の矩形 `[290,166,700,500]` は不変 | `uses the only screen`、`keeps one … dedicated window`、`preserves ordinary windows`、`ignores repeated key notifications`、`dedicated_foot` |
| V015 | 待機失敗で存在を確定できないとき、次の通知でも起動1件のまま | `does not launch again after a wait failure` |
| V016–019 | 未起動の押下で1件、出現遅延中の再押下も1件、出現で入力先ID 2、次の押下で同じIDが最小化 | `ignores repeated key notifications`、B01–B11、`dedicated_foot` |
| V020–021 | 遮蔽なし・一部・完全を別試行。同一IDを前面化し、最小化後も同一IDで復元。仮想では起動と復元の入力先がID 2 | `raises the same blurred window`、`minimizes, restores on the other screen`、`dedicated_foot` |
| V022–023 | 同期起動例外・窓出現前終了後は次の通知で再試行。仮想ではID 2 の窓・子プロセス終了後に新しいID 4 が起動し、最後のID 6 も閉じる操作で終了 | `retries a synchronous launch failure`、`allows a new launch after the tracked app exits`、`changed_command`、`dedicated_only` |
| V024–027 | 警告後も起動1件。通知なしによる再操作はなく、通知ごとに状態遷移。最小化操作の履歴に入力先指定なし | `warns about a delayed window without restarting` |
| V028–030 | 単画面、および主副で起動・キー復元。押下直後のポインター移動は結果を変えず、Blurred は元画面 | `uses the only screen`、`launch and key restore on monitor`、B01–B11 |
| V031–033 | 表示中／最小化中、画面と最小化を保ってWSを移動。仮想でWS 0→1→0、WS 1 でキー最小化・復元しても現在WSは1。入力喪失だけでは矩形・最小化を変更しない | `keeps one … dedicated window`、`minimizes, restores on the other screen`、`dedicated_foot` |
| V034–036 | 起動・復元のフレームとバッファ `[0,0,1280,800]`、作業領域は前後とも `[0,32,1280,768]`。全域配置に最大化・全画面化を使う操作なし | `a placement request is not treated as a confirmed client rectangle`、`dedicated_foot` の `placement_history`、B01–B11 |
| V037–039 | inotify は自己検査の書込み・置換を検知し、測定中は `events=[] contents_unchanged=True`。透過設定 `alpha=0.85` は不変。復元前後に foot PID 407、シェル PID 408、ジョブ PID 413 を維持、同ジョブのサンプルは順序2→4 | `maintains the foot configuration`、`dedicated_foot`、V037 監視ログ |
| V040–043 | 主画面、初期配置確定前、縮小、他窓・Shell からの入力再取得を比較。副画面では抑止なし。仮想でパネル位置のクリックが専用端末のマウス入力に到達。Overview、両 Switcher、Shell メニューで描画が戻り、専用窓への入力復帰後は再び抑止。Switcher 中のピック結果には切替UI自身が影響する | `suppresses the panel on primary input`、`restores panel input during a Shell grab`、`returns the panel to standard presentation`、`leaves the panel standard on the secondary screen`、`dedicated_foot` |
| V044–045 | キーと外部最小化・復元を比較。仮想の Application Switcher の同グループ `[2,1]→[1]→[2,1]`、Window Switcher `[2,1]→[1]→[2,1]`、Overview `[1,2]→[1]→[1,2]`。専用窓だけの場合は三一覧とも空になり、同じ窓を復元 | `reapplies full geometry on a GNOME restore`、`assert_lists`、`dedicated_only` |
| V046–050 | 表示中・最小化中に無効化しても子プロセスとID 2が存続し、パネル・一覧・拡張が付与した全WS表示は標準に戻る。F1→F2、引数・ID変更後も既存窓は維持し、次回だけ別クライアントを起動 | `keeps the same … window across disable`、`disable does not clear a workspace setting the extension did not add`、`dedicated_foot`、`changed_command` |
| V051–054 | 手動移動・拡縮・Super＋上下左右の状態と復帰先を検査。仮想では縮小 `[60,60,1080,620]`、左右 `[0,32,640,768]`／`[640,32,640,768]`、最大化を観測し、前面化・外部復元で `[0,0,1280,800]` に復帰 | `allows … before the next focus or restore operation`、`restores a manually shrunken window to another monitor`、`reapplies full geometry on a GNOME restore`、`dedicated_foot` |
| V055–060 | 解像度と倍率を分け、Starting・Focused・Blurred で対象出力消失と全消失を検査。残存出力の再採番、画面ゼロで配置なし、再接続時の主画面、最小化中の全変更で復元しないことを確認。仮想の単画面は基準値であり、実出力の切断ではない | `reconfigures the same shown window`、`uses the primary after loss`、`keeps the target output`、`never restores a minimized window`、`keeps a minimized window and its process`、`dedicated_foot` |

B01–B11 は `tests/dedicated-window.test.mjs` の同名試験で全件成功。100%/100% と 100%/200% の代表論理寸法を使い、五状態における押下直後の移動と表示安定後の配置、入力、最小化、パネル、一覧用属性を照合した。倍率そのものではなく、同じ前提・遷移で同じ論理矩形が渡る条件を同値とした。端数倍率の丸めや実画面の画素はこの同値性に含めない。

### Gherkin の展開条件

42件の単独シナリオは上表の同番号のV行に対応する。残りの67件は次の18定義から展開され、複数の条件を一つの連続試験で観測する箇所もある。試験件数から展開例数を推定していない。

| V | 例数 | 条件から証拠への対応 |
|---|---:|---|
| V002 | 2 | 未指定・相対を `launches using the selected config` の別パラメーターで実行 |
| V003 | 3 | shortcut、command、app-id を一つずつ削除し `warns and does not start or rewrite settings` で判定 |
| V007–009 | 3ずつ | 旧のみ・不正・競合を `warns and does not start or rewrite settings` と `rejected_settings` で個別に観測 |
| V010 | 2 | 空白なし・空白と `$HOME` を含む場合を `executes the dedicated app directly` で比較 |
| V011 | 3 | 単画面は `uses the only screen`、複数画面は B 行、別WSは `keeps one … dedicated window` |
| V012 | 3 | 普通窓0、1、2から順に開き、`preserves ordinary windows` で3までを観測 |
| V013 | 4 | 普通のfootのみ・別アプリのみ・共存の起動と、専用・普通共存での最小化を `preserves ordinary windows` で観測 |
| V020 | 3 | 遮蔽なし・一部・完全を `raises the same blurred window` で観測 |
| V028 | 6 | Idle と Minimized のそれぞれで、単画面・複数画面の主・副。`uses the only screen`、`launch and key restore on monitor` |
| V032 | 3 | Focused、Blurred、Minimized で `keeps one … dedicated window` のWS往復。実窓は `dedicated_foot` で連続観測 |
| V040 | 5 | 主画面初期入力、他窓から再取得、Shellから再取得、入力を保ったまま縮小、縮小後の再取得。`suppresses the panel on primary input`、`restores panel input during a Shell grab` |
| V043 | 9 | Overview・両Switcher・Shellメニュー・他窓・副画面への移動・最小化を `returns the panel to standard presentation`、副画面の初期入力と再取得を `leaves the panel standard on the secondary screen`。同じ stage grab 条件はダブルで共有し、Shell 操作の違いは仮想で観測 |
| V051 | 7 | 手動移動・サイズ変更・上下・最大化からの下・左右を `allows … before the next focus or restore operation` で比較。実キーは `dedicated_foot` |
| V055 | 2 | 解像度・倍率を `reconfigures the same shown window` の別条件で試験 |
| V056 | 3 | Starting・Focused・Blurred で表示先だけ切断。`uses the primary after loss` の `target` 条件 |
| V058 | 3 | Starting・Focused・Blurred で全出力切断。`uses the primary after loss` の `all` 条件 |

### 追加検証の根拠

- V023: 別クライアントがすぐ終了した場合に窓が残る反例。Mutter が起動側FDを launcher に保持する経路を照合し、起動直後に launcher を明示解放した。成功・同期失敗の解放回数と仮想の共存・単独の通常終了を再確認した。
- V052/V054: 最大化解除直後に配置すると仮想のフレームが `[0,0,1280,768]`、バッファが `[0,0,1280,800]` になる反例。Wayland の configure/ack 履歴を取得し、解除に伴うサイズの反映と配置要求を分けた。仮想で左右配置・最大化からの復帰を再実行しフレームとバッファが一致した。
- V032/V035: 既存のWS移動で仮想の全域窓が `y=32` にずれた。変更後はWS 0→1→0で同一ID、WS 1でも原点 `y=0` と全域矩形を維持した。無効化で拡張が付与した全WS表示だけを解除した。

### 実機で後続確認する範囲

未実施であり実機合格には数えない。`specs/5/verification.md:33–47` の手順で、V026/V028 と B01–B11 の物理キー・押下時ポインター、V035/V055 の異倍率・端数倍率での四辺と画素、V038–039 の実透過・端末内容の全要素、V040–045 の物理クリック・一覧表示、V051–060 の物理操作・実出力の切断と再接続を比較する。仮想ではジョブの継続と設定値を確認したが、透過の見た目、履歴、入力途中の文字、端末内アプリの全状態は未確認。

## 旧登録方式の記録

以下は Issue #5 より前の検証履歴。旧設定や旧試験のコマンドは現行の受入試験を表さず、成功証拠として再利用しない。

### 旧版の実行と証拠

対象は Debian 13、GNOME Shell 48.7-0+deb13u2、Mutter 48.7-0+deb13u1、foot 1.21.0-2。実結合は非root、隔離D-Bus、一時HOME、ソフトウェア描画の単一1280×800仮想Wayland画面（S）を使用。Nodeの単体・ダブルは実クライアントの描画や実入力の証拠にしない。

リポジトリのルートで以下を実行する。ログと終了コードは別々に保存する。Dockerのビルドログはベースイメージと構築後のイメージ識別子を、検査ログは使用したパッケージの版とケース別の観測履歴を含む。

```sh
make docker-build </dev/null >docker-build.log 2>&1
printf '%s\n' "$?" >docker-build.exit
make docker-test </dev/null >docker-test.log 2>&1
printf '%s\n' "$?" >docker-test.exit
timeout 350s docker run --rm --init --network=none \
  -e COMPARE_FOOT_SETTINGS=1 -e CHECK_FOOT_CLICKS=1 \
  borderless-fullscreen-test:debian13 make test-integration \
  </dev/null >docker-additional.log 2>&1
printf '%s\n' "$?" >docker-additional.exit
```

## 要求別記録

「S」は上記の実結合、「ダブル」は `make test-unit`。検査の全条件は [第2版](specs/1/verification.md) を正とする。

| REQ | 確認方法・結果 | 証拠と未確認範囲 |
|---|---|---|
| 001 | スキーマ実値は `['foot']`。ダブルでfootのみ初期適用 | `distribution.test.mjs`、V1・Pログ。通常起動の実footclientは後続確認 |
| 002 | footとfootclientを登録すると両方に配置・入力時非表示（ダブル） | V1登録履歴。実アプリの識別子は後続確認 |
| 003 | 空登録で既存窓の再配置・バー非表示なし（ダブル） | V1空登録・再有効化履歴 |
| 004 | 重複と単独で配置操作・結果が一致（ダブル） | V1重複比較 |
| 005 | 編集後も既存・新規は旧登録。同じ窓を再有効化すると反映（ダブル） | V1連続履歴 |
| 006 | 配布物に `prefs.js` なし | `distribution.test.mjs`。実設定画面の一覧は未確認 |
| 007 | 未登録の最大化窓を維持（ダブル・S） | P、V5で未登録のX。実Firefox固有の結果ではない |
| 008 | 副画面の初期状態を維持（ダブル） | P。Mの副画面往復は未確認 |
| 009 | 初期全画面・左右分割を変更しない（ダブル） | P。実Mutterの各タイル状態は未確認 |
| 010 | 再有効化で同じ窓を現在条件で判定（ダブル・S） | V1・V2・V7・V8 |
| 011 | Sの新規通常・最大化窓を配置。厳格設定の背後起動で同じ窓の配置を確定 | V2確定矩形、下記の配置診断 |
| 012 | Sの既存・新規最大化から最大化フラグ0 | V2、V8 |
| 013 | Sの4条件と厳格設定の背後起動2条件で確定矩形が主画面と一致 | V2と配置診断。上端の空白・タイトルバーの目視とF・Mは未確認 |
| 014 | Sの実footでバーの最上行・中央・最下行・直下の3ボタンを受信 | 追加V3の12件。F・Mと実ポインターは未確認 |
| 015 | 配置は取得した主画面矩形で決定。バー高は計算に使用しない | `controller.js`、`placement.js`、V2。端数倍率と主画面の非ゼロ原点の実測は未確認 |
| 016 | 拡張は通常窓のまま配置し、footの背景設定を変更しない | `placement.js`、V4。実際の透過の見え方は未確認 |
| 017 | 拡張による不透明度変更はバーのみ | `extension.js`、`panel.js`。文字の画像比較は未確認 |
| 018 | 配置・バー制御に背景画像の生成・描画経路なし | `placement.js`、`panel.js`。動く背景を使った画像比較は未確認 |
| 019 | Sで設定を一項目ずつ変え、セル丸めと装飾オフセットを再確認 | `V4 settings comparison`。READMEに設定を記載。F・Mの必要性は未確認 |
| 020 | 操作中の書込・置換イベントなし、設定バイト列不変 | `V4 config watch`、直接書込・置換の検出確認 |
| 021 | A・Bへの実入力でバー非表示、未登録への入力・背後開閉では標準 | P、V5、V6 |
| 022 | バー非表示でも作業領域 `[0,32,1280,768]` を維持 | V2・V5。バーの予約を解除しない |
| 023 | 同じA・B・Xを切替中も作業領域不変。別試行の予約変更を検出 | `V5 Shell`、`V5 work-area control` |
| 024 | 切替中の全窓の矩形不変。別試行の位置・サイズ変更を検出 | `V5 Shell`、`V5 resize control` |
| 025 | 各実端末の行列数不変。別試行でPTYの変更通知と行列数差を検出 | `V5 terminal`、`V5 resize control` |
| 026 | 対象外・stageへの実入力移管・別アプリ全画面で無効時の状態と一致 | V5・V6の受信・表示・pick記録 |
| 027 | 最後の対象を閉じると全画面の未登録窓に入力が戻り、バーは強制表示されない | V6 `last A closed` の無効・有効比較 |
| 028 | 移動・拡大・縮小・最大化後に当該窓を除外し、同名新規窓・再有効化で再判定（ダブル） | V7。実機の操作イベント順は未確認 |
| 029 | 画面構成・主画面・解像度・倍率変更後は再有効化まで停止（ダブル） | V8。実出力変更は未確認 |
| 030 | 停止・無効化で表示とpickが標準に復帰（ダブル、無効化はSでも確認） | V8。実出力変更による停止は未確認 |
| 031 | Sで無効化前後の同一窓の位置・寸法・最大化解除状態を保持 | V8の窓IDと確定矩形 |

V5ではA・Bを別々に起動したfoot、Xを別app-idの最大化footにした。未登録・最大化・実入力という条件と双方向の切替を保ち、Xの端末行列数も検査する。Sの数値はF（端数倍率）やM（異倍率の二画面）の丸め・座標・画面所属を代表しない。

V5は操作の前・途中・描画後、Shellの作業領域・位置・サイズ変更通知、各PTYの `SIGWINCH` と `TIOCGWINSZ` の履歴を比較する。別試行の変更で観測器の検出を確認する。通知の集約・遅延や採取間隔の間に変化して戻ると、観測できない場合がある。

### 背後起動した同じ窓の配置診断（REQ-011・013）

```sh
timeout 350s docker run --rm --init --network=none \
  -e TRACE_BACKGROUND_PLACEMENT=1 borderless-fullscreen-test:debian13 \
  make test-integration </dev/null >docker-background-placement.log 2>&1
printf '%s\n' "$?" >docker-background-placement.exit
```

Sで最大化した未登録窓Xを維持し、別々に起動した通常状態のfoot Aを窓IDごとに前面へ移して、実キー受信と確定矩形を比較した。通常設定では `[0,0,1280,800]` に確定し、実入力中にバーが非表示になった。厳格設定では起動後すぐ、および全域のconfigureを観測してから前面へ移す両条件で、Aが実際にキーを受信しても8秒以内に `[0,0,700,500]` から更新されず、バーは標準のままだった。診断コマンドは終了2。通常起動と背後開閉を分けた必須V6の成功は、この結果を覆さない。

厳格設定の両試行では、1280×800の `set_window_geometry` を送った後、フォーカス状態のconfigureへの応答で新バッファをattachする前に `wl_surface.commit` が送られた。続く1280×800バッファのattachとcommitにgeometryの再指定はなかった。通常設定ではgeometry指定と新バッファのattachが同じcommitに入った。Mutter 48.7の `meta_wayland_xdg_surface_post_apply_state` は新しいgeometry指定を処理し、`meta_wayland_shell_surface_determine_geometry` はその矩形を当該surfaceの境界と交差させる。この経路は観測された順序と整合するが、Mutter内部の値は計測していない。初期配置後の入力切替で再配置を発行する回避処理は追加していない。

上の終了2とプロトコル順序は修正前の記録。クローンなしの対照ではバッファ矩形が1280×800に達しても、確定矩形は700×500だった。透明で入力を受けないクローンを試験側でマップした対照では厳格設定の両条件が確定した。

修正後は新規窓が入力先でない場合、初期配置中に透明で入力を受けない `Clutter.Clone` をマップする。配置確定、除外、閉鎖、停止、無効化または配置要求失敗で破棄をメインループに委ねる。試験側のクローンなしで、厳格設定の即時切替とconfigure確認後の切替の両方で `[0,0,1280,800]` に確定し、同じ窓がキーを受信してバーが非表示になった。診断は終了0。初期配置確定後の入力切替から再配置は要求しない。

## 後続実機手順

実機の操作は実機担当者が明示的に許可された環境で行う。最初に上の自動検査を実行してログを保存し、実機では [第2版](specs/1/verification.md) の各ケースの操作・期待値を省略しない。各試行の前に `gnome-shell --version`、`foot --version`、`gsettings get org.gnome.mutter experimental-features` の出力、GNOMEのディスプレイ設定（解像度・倍率・主画面）、拡張とfootの設定を記録する。F・Mは構成変更後に拡張を再有効化してから検査を始める。

| 対象 | 操作と期待値 | 保存するもの・残るリスク |
|---|---|---|
| V1・V2（REQ-001〜013、015、022） | READMEの登録コマンドで初期・空・複数・重複を比較。S・F・Mで、既存と新規を分け、通常・最大化・初期全画面・左右分割およびMの副画面を確認 | app-id・設定・画面構成・判定前後の画像と矩形。副画面、端数倍率での座標差やタイル判定はSだけで保証しない |
| V3・V4（REQ-013〜020） | バーの最上行・中央・最下行・直下で各ボタンを試し、端末受信とバー無反応を確認。異なる二つの `alpha` で動く明暗模様を背後に置き、通常表示と対象表示の上端・中央・四隅を比較。必要設定を一項目ずつ変更 | クリック座標・端末受信ログ・比較画像・設定差分。実際の文字・装飾・透け方は矩形だけでは判定しない |
| V5・V6（REQ-007〜008、021〜027） | 同じA・B・最大化Firefoxで X→A→B→X→B→A→X。MではAと副画面のfootを往復。V6は背後開閉、入力喪失、別アプリ全画面、最後の閉鎖を無効時と比較 | ウィンドウ識別子、作業領域・全矩形・各端末の行列数・受信先の履歴。クリック試行を混ぜない。実Firefoxと物理画面での動作、観測間隔内の変化に注意 |
| V7・V8（REQ-010、021、028〜031） | Aだけを移動・拡大・縮小・最大化しB→Aで結果を保持するか確認。画面構成・主画面・解像度・倍率を個別に変更して元に戻し、再有効化まで停止を確認。別試行で同一窓を無効化し配置を保持 | 操作前後の窓ID・矩形・最大化状態、表示・入力・再有効化記録。OS自身による再配置と拡張による変更を分ける |

V3の端末入力の採取には `foot -o main.resize-by-cells=no -o csd.preferred=none python3 tests/observe-terminal.py /path/to/new-clicks.jsonl --mouse` を使用できる。V5の端末寸法採取は `--mouse` なしで各実端末に別ファイルを指定し、先頭のreadyレコードのPIDに `kill -USR1 PID` を送って基準・途中・後の値を採取する。`resize` レコードも含めて直前値・基準値と照合する。この手順だけでは窓・作業領域の通知を採取しないため、必須V5の代替にしない。
