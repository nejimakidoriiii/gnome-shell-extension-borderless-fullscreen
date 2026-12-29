# Borderless Fullscreen

Debian 13 の GNOME Shell 48・Mutter 48.7・Wayland 向けの foot 用拡張です。主画面の対象端末を通常ウィンドウのまま主画面全域に配置し、実際にその端末へキー入力が渡る間だけトップバーの描画とポインター入力を抑止します。作業領域の予約は解除しません。対象環境での受入検証状況は下記を参照してください。

## 導入と登録

以下はリポジトリのルートから、拡張を導入するユーザーで実行します。

```sh
uuid=borderless-fullscreen@nejimakidoriiii
dir="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$uuid"
install -d "$dir/schemas"
install -m 644 metadata.json extension.js controller.js selection.js placement.js panel.js "$dir/"
install -m 644 schemas/*.gschema.xml "$dir/schemas/"
glib-compile-schemas --strict "$dir/schemas"
```

GNOME の Wayland セッションからログアウトして入り直し、`gnome-extensions enable "$uuid"` で有効化します。`gnome-extensions disable "$uuid"` でバーは GNOME 標準に戻ります。端末を元の矩形や最大化状態に戻す操作は行いません。

専用の設定画面はありません。既定値は `['foot']` だけです。編集は無効化して再度有効化した時点で反映されます。空配列は全窓を対象外にし、重複は一件として扱います。

```sh
schema=org.gnome.shell.extensions.borderless-fullscreen
gsettings --schemadir "$dir/schemas" get "$schema" app-ids
gsettings --schemadir "$dir/schemas" set "$schema" app-ids "['foot', 'footclient']"
```

画面構成、主画面、解像度、拡大率が変わると拡張の制御は停止します。現在の画面で再判定するには無効化して再度有効化してください。適用後に手動操作した端末は、その窓を閉じるか拡張を再有効化するまで対象外になります。

## foot の設定と検証状況

拡張は foot の設定を読み書きしません。既存の背景透過設定（foot 1.21 の `[colors]` の `alpha`）を変更しません。通常窓で全域を使うには、利用者が `$XDG_CONFIG_HOME/foot/foot.ini`（未設定時は `~/.config/foot/foot.ini`）の既存セクションに以下を設定してください。書き換える前に `foot -o main.resize-by-cells=no -o csd.preferred=none` でも比較できます。

- `[main]` の `resize-by-cells=no`：配置寸法をセルサイズの倍数に制限しません。対象版の仮想 1280×800 画面で `yes` に変えると、foot が 1278×793 に丸め、全域を覆いませんでした。
- `[csd]` の `preferred=none`：foot の装飾を抑えます。同条件で `server` に変えると、Mutterの外枠は同じでも、footが報告した装飾込みの幾何情報に上端の26pxオフセットが入りました。実画面のタイトルバー・空白は V3 で確認してください。

上端に余白がある場合は `[main]` の `pad` も一項目だけ変え、端末自身の余白と配置のずれを切り分けてください。実機での必要性と、端数倍率・異倍率の複数画面での結果は未確認です。

## 検証

| コマンド | 前提 | 対象 |
|---|---|---|
| `make check` | Node 24、TypeScript、Python 3、Bash、ShellCheck、GLibツール | 静的・構文・型・スキーマ |
| `make test-unit` | Node 24、Python 3、Linux PTY、GLibツール | 単体・Shellダブル（P01〜P11を含む）とPTY観測器 |
| `make test-integration` | Debian 13・GNOME Shell 48・Mutter 48.7・foot、非root。隔離セッションのみ | 仮想WaylandでV2・V4・V5・V6・V8 |
| `make test` | 上記すべて | 全必須テスト。失敗・未実行を成功扱いしない |
| `make docker-build` | Docker、ベースイメージとDebianパッケージの取得が可能 | このリポジトリのDockerfileから専用イメージを再構築 |
| `make docker-test` | 上記の専用イメージ | ネットワークとホストの画面・設定を共有せず、非rootで同じ `make test` |

リポジトリのルートで `make docker-build`、続いて `make docker-test` を実行します。ローカル実行も同じ `tests/shell-smoke.sh` が一時HOME、プライベートD-Bus、ソフトウェア描画の仮想Waylandを用意します。デバッグ用のShell評価はこの専用セッションだけで使い、通常のデスクトップでは有効にしないでください。

[検証結果と後続実機手順](VERIFICATION.md) と [第2版の合否条件](specs/1/verification.md) を参照してください。仮想環境での成功は実機受け入れの成功ではありません。
