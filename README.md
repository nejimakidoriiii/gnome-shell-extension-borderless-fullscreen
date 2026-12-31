# Borderless Fullscreen

Debian 13 の GNOME Shell 48・Mutter 48.7・Wayland 向けの拡張です。ショートカットで専用窓を一つ起動し、別の画面やワークスペースでも同じ窓で作業を続けられます。普通に起動した窓には干渉しません。

## 導入と登録

以下はリポジトリのルートから、拡張を導入するユーザーで実行します。

```sh
uuid=borderless-fullscreen@nejimakidoriiii
dir="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$uuid"
install -d "$dir"
install -m 644 metadata.json extension.js config.js controller.js selection.js placement.js panel.js session.js monitors.js window-lists.js "$dir/"
```

`XDG_CONFIG_HOME` が絶対パスならその配下、それ以外（未設定・空・相対パス）は `$HOME/.config` 配下に `gnome-shell-extension-borderless-fullscreen/config.json` を手動で作成します。設定先は GNOME Shell セッションの環境で決まります。新規作成時の例です。

```sh
case "${XDG_CONFIG_HOME-}" in
    /*) config_home=$XDG_CONFIG_HOME ;;
    *) config_home="$HOME/.config" ;;
esac
config_dir="$config_home/gnome-shell-extension-borderless-fullscreen"
mkdir -p "$config_dir"
(set -C; printf '%s\n' '{"shortcut":"F1","command":["foot","--app-id=dedicated-foot"],"app-id":"dedicated-foot"}' > "$config_dir/config.json")
```

`shortcut`、`command`、`app-id` は必須です。`command` は実行ファイルと引数を要素ごとに分けた配列です。シェル展開を行わず、空白を含む引数もそのまま渡します。アプリに実際に指定する ID を `app-id` にも記載してください。foot は `--app-id=ID`、`--app-id ID`、`-a ID`、`-aID` を使用できます。別のアプリでも専用IDを指定し、同じ Wayland 接続で装飾なし・サイズ変更可能な通常窓を一つ開き、そのプロセスが終了まで存続する必要があります。既存サーバーに起動を委ねるモードは使用しないでください。

foot の設定上書きでも専用IDを指定できます。たとえば `"command":["foot","-o","app-id=dedicated-foot"]` または `"command":["foot","--override=main.app-id=dedicated-foot"]` です。直接指定と設定上書きを併用した場合は、引数順で最後に適用されるIDが設定の `app-id` と一致する場合だけ起動します。

旧 `app-ids` 方式は廃止しました。旧設定だけ、不正な設定、キー競合では警告を記録し、新規起動や設定上書きを行いません。`journalctl --user -b` で `Borderless Fullscreen:` の警告を確認できます。

GNOME の Wayland セッションからログアウトして入り直し、`gnome-extensions enable "$uuid"` で有効化します。設定を編集したら拡張を無効化して再有効化してください。無効化は端末を閉じず、パネルと一覧を標準に戻します。再有効化では同じ窓を引き継ぎ、新キーは直ちに、新コマンドとIDは次回の新規起動から使います。

## 操作

- 未起動時は押下時のポインターの画面で起動します。起動中の再押下は無視し、窓が出なければ警告します。待ち時間だけを理由に再起動しません。
- 専用窓が入力先なら最小化し、別の入力先なら現在の窓の画面で前面に戻します。最小化中に押すと、押下時のポインターの画面で同じ窓を復元します。キー以外で復元した場合は GNOME の表示先を使います。
- 主画面で専用窓が実際に入力を受ける間だけトップパネルの描画・入力を抑止します。作業領域は変更しません。有効中は、アプリIDと起動接続の所有権で専用窓を判別できた時点から、開いているものも含め Dash の実行中表示、Overview のプレビューとワークスペース縮小表示、両 Switcher の表示・選択から除外します。起動時の判別前だけ表示・選択される場合があります。再有効化で引き継ぐ判別済みの窓には猶予を設けません。お気に入りの登録は変えません。
- 専用窓が実際に入力を受ける間は、キーボードによる最大化・解除・切替・左右配置を、割り当てを変更した場合も無効にします。別機能に割り当てた Super＋矢印は対象外です。無効化すると一覧と操作キーは標準動作に戻ります。
- 手動の移動・サイズ変更を妨げません。前面化・復元時に通常窓で画面全域に戻します。表示先が切断された場合は現在の主画面へ移り、画面がなくなれば再接続を待ちます。画面構成が変わっても最小化中の窓は勝手に復元しません。

## foot の設定と検証状況

拡張は foot の設定を読み書きしません。既存の背景透過設定（foot 1.21 の `[colors]` の `alpha`）を変更しません。通常窓で全域を使うには、利用者が `$XDG_CONFIG_HOME/foot/foot.ini`（未設定時は `~/.config/foot/foot.ini`）の既存セクションに以下を設定してください。書き換える前に `foot -o main.resize-by-cells=no -o csd.preferred=none` でも比較できます。

- `[main]` の `resize-by-cells=no`：配置寸法をセルサイズの倍数に制限しません。
- `[csd]` の `preferred=none`：foot の装飾を抑えます。タイトルバー・四辺の空白の確認は V035 を参照してください。

上端に余白がある場合は `[main]` の `pad` も一項目だけ変え、端末自身の余白と配置のずれを切り分けてください。実機での必要性と、端数倍率・異倍率の複数画面での結果は未確認です。

## 検証

| コマンド | 前提 | 対象 |
|---|---|---|
| `make check` | Node 24、TypeScript、Python 3、Bash、ShellCheck | 静的・構文・型 |
| `make test-unit` | Node 24、Python 3、Linux PTY | JSON設定・専用窓制御（B01〜B11を含む）とPTY観測器 |
| `make test-integration` | Debian 13・GNOME Shell 48・Mutter 48.7・foot、非root。隔離セッションのみ | 仮想 Wayland での専用窓と普通窓の観測 |
| `make test` | 上記すべて | 全必須テスト。失敗・未実行を成功扱いしない |
| `make docker-build` | Docker、ベースイメージとDebianパッケージの取得が可能 | このリポジトリのDockerfileから専用イメージを再構築 |
| `make docker-test` | 上記の専用イメージ | ネットワークとホストの画面・設定を共有せず、非rootで同じ `make test` |

リポジトリのルートで `make docker-build`、続いて `make docker-test` を実行します。ローカル実行も同じ `tests/shell-smoke.sh` が一時HOME、プライベートD-Bus、ソフトウェア描画の仮想Waylandを用意します。デバッグ用のShell評価はこの専用セッションだけで使い、通常のデスクトップでは有効にしないでください。

[今回の必須検証](specs/7/verification.md) と [専用窓の実機手順](specs/5/verification.md) を参照してください。仮想環境での成功は実機受け入れの成功ではありません。

実機で再現するときは、GNOME Shell・foot の版、画面の解像度・倍率・主画面、`org.gnome.mutter` の `experimental-features`、拡張と foot の設定を記録します。[初期仕様の実機手順](specs/1/verification.md) にも既存動作の確認手順があります。入力バイトや端末寸法を比較するときは、試行ごとに別のログを指定して `python3 tests/observe-terminal.py /path/to/events.jsonl` を端末の子プロセスとして起動し、記録された PID に `SIGUSR1` を送って寸法を採取します。マウス入力を確認するときは `--mouse` を指定します。
