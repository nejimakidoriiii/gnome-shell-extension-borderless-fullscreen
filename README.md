> [!IMPORTANT]
> このプロジェクトのコードは [TAKT](https://github.com/nrslib/takt) を使用して 100% 生成 AI が書いています。
> 
> <p align="center">
>   <img src="https://raw.githubusercontent.com/nejimakidoriiii/gnome-shell-extension-borderless-fullscreen/refs/heads/asset/powered-by.svg" alt="powered by" height="60"><br>
>   <a href="https://github.com/nrslib/takt"><img src="https://raw.githubusercontent.com/nejimakidoriiii/gnome-shell-extension-borderless-fullscreen/refs/heads/asset/takt-logo.svg" alt="TAKT" height="80"></a>
> </p>

# Borderless Fullscreen

https://github.com/user-attachments/assets/58321375-09e9-4026-9f29-4137b9172619

Borderless Fullscreen は、**背景の透過を保ったまま端末を画面いっぱいに表示できる** GNOME Shell 拡張機能です。Quake スタイルで、ショートカットキーを押すと端末が開き、もう一度押すと隠れます。

GNOME の Wayland セッションでは、端末アプリで背景を半透明に設定していても、フルスクリーンモードに切り替えると背後のウィンドウが見えなくなります。

そこで、この拡張機能はフルスクリーンモードを使わず、トップパネルを非表示にして枠のない通常のウィンドウを画面の端まで広げます。端末アプリで設定した透過度が保たれるので、たとえば背後のブラウザに表示した手順を読みながらコマンドを入力できます。

端末を隠しても、実行中のコマンドはそのまま動き続けます。別のモニターやワークスペースから呼び出しても、同じ端末で作業を続けられます。通常の方法で開いた端末には影響しません。

## 利用できる端末アプリ

次の条件を満たす Wayland 対応の端末アプリを使えます。

- 起動時に専用のアプリ ID（`app-id`）を指定できる。
- タイトルバーや枠を非表示にでき、ウィンドウのサイズを自由に変更できる。
- 起動したプロセスが自分でウィンドウを一つ開き、閉じるまで動作し続ける。起動済みのサーバーに新しいウィンドウの作成を依頼する方式は使えません。

背景を透かすには、背景透過に対応した端末アプリを選んでください。不透明な背景でも、ショートカットキーによる表示の切り替えや全画面表示は使えます。

## インストール

対象環境は Debian 13 の GNOME Shell 48、Mutter 48.7、Wayland です。端末で `echo "$XDG_SESSION_TYPE"` を実行し、`wayland` と表示されることを確認してください。

### 1. 拡張機能をインストールする

[GitHub Releases](https://github.com/nejimakidoriiii/gnome-shell-extension-borderless-fullscreen/releases) で、最新リリースの **Assets** から `borderless-fullscreen@nejimakidoriiii.shell-extension.zip` をダウンロードします。`Source code (zip)` はインストール用ではありません。

ZIP ファイルは**展開せずに**、保存先のフォルダーで端末を開き、次のコマンドを実行します。

```sh
gnome-extensions install borderless-fullscreen@nejimakidoriiii.shell-extension.zip
```

### 2. ショートカットキーと起動するアプリを設定する

`config.json` に呼び出し用のキー、端末の起動コマンド、専用のアプリ ID を指定します。起動コマンドで指定する ID と `app-id` の値を一致させてください。

```sh
case "${XDG_CONFIG_HOME-}" in
	/*) config_home=$XDG_CONFIG_HOME ;;
	*) config_home="$HOME/.config" ;;
esac
config_dir="$config_home/gnome-shell-extension-borderless-fullscreen"
mkdir -p "$config_dir"
printf '%s\n' "$config_dir/config.json"
```

表示されたパスにテキストエディターで `config.json` を作成します。すでにファイルがある場合は、そのファイルを編集してください。

#### 設定例：foot で背景を透かす場合

以下は **F1** で foot を呼び出す例です。別の端末アプリを使う場合は、`command` と `app-id` をそのアプリに合わせて変更してください。

```json
{
  "shortcut": "F1",
  "command": [
    "foot", "--app-id=quake-terminal",
    "-o", "colors.alpha=0.85",
    "-o", "main.resize-by-cells=no",
    "-o", "csd.preferred=none"
  ],
  "app-id": "quake-terminal"
}
```

`colors.alpha=0.85` は背景の不透明度を 85% にする指定です。値を小さくすると背後のウィンドウが見えやすくなります。普段の透過設定を使う場合は、`"-o", "colors.alpha=0.85",` の行を削除してください。これらの起動オプションは専用の端末だけに適用され、`foot.ini` は変更しません。

### 3. 拡張機能を有効にする

作業中のファイルを保存してから、GNOME からログアウトし、Wayland セッションにログインし直します。端末を開いて次のコマンドを実行します。

```sh
gnome-extensions enable borderless-fullscreen@nejimakidoriiii
```

設定したキーを押して端末が開くことを確認します。以下では **F1** を例に説明します。**F1** を割り当てると、拡張機能が有効な間はほかのアプリで **F1** を押してもヘルプは開きません。

## 使い方

| F1 を押すときの状態 | 結果 |
|---|---|
| 専用の端末をまだ開いていない、または閉じた後 | マウスポインターがあるモニターに新しい端末が開きます。 |
| 専用の端末に入力している | 端末が最小化されます。実行中のコマンドは止まりません。 |
| 専用の端末を最小化している | マウスポインターがあるモニターに同じ端末が戻ります。 |
| 専用の端末を最小化せず、別のウィンドウで作業している | 作業中のウィンドウがあるモニターに専用の端末が移り、最前面に表示されます。 |

別のモニターに端末を移すには、**F1** で最小化し、移動先にマウスポインターを置いて、もう一度 **F1** を押します。手動で移動したりサイズを変えたりしても、次に呼び出すと画面いっぱいに戻ります。

### 通常のウィンドウとの違い

- 専用の端末は、アクティビティ画面のプレビュー、Dash の実行中アプリ、**Alt+Tab** などの切り替え一覧には表示されません。呼び出すときは **F1** を使います。
- メインモニターで専用の端末に入力している間だけ、GNOME のトップバーが隠れます。別のウィンドウに切り替えると再び表示されます。
- 専用の端末に入力している間は、最大化、その解除、左右への分割配置に割り当てたショートカットキーは使えません。

## 設定の変更

通常の設定ファイルは `~/.config/gnome-shell-extension-borderless-fullscreen/config.json` です。GNOME のセッションで `XDG_CONFIG_HOME` に絶対パスを設定している場合は、`~/.config` をそのパスに読み替えてください。

次の 3 項目はすべて必須です。

| 項目 | 設定内容 |
|---|---|
| `shortcut` | 呼び出しに使うキー。たとえば `"F1"` を `"F12"` に変更できます。 |
| `command` | 起動するアプリと引数。引数は一つずつ引用符で囲み、カンマで区切ります。`~` や `$HOME` は展開されません。 |
| `app-id` | 専用ウィンドウを識別する ID。設定例では `quake-terminal` です。 |

保存後、次のコマンドで設定を読み込み直します。

```sh
gnome-extensions disable borderless-fullscreen@nejimakidoriiii
gnome-extensions enable borderless-fullscreen@nejimakidoriiii
```

開いている端末はそのまま残り、新しいショートカットキーをすぐに使えます。`command` と `app-id` の変更は、端末を閉じて次に起動したときに反映されます。

## 困ったときは

### キーを押しても端末が開かない

1. `command` に指定した起動コマンドを通常の端末で実行し、ウィンドウが開くことを確認します。
2. `config.json` の `app-id` が起動コマンドの ID と一致しているか確認します。旧形式の `app-ids` は使えません。
3. ほかの機能が同じキーを使用している場合は、`shortcut` を空いているキーに変更します。設定を保存したら、拡張機能を無効にしてから再度有効にします。

起動処理中にキーを繰り返し押しても、別の端末は起動しません。開かない場合は、次のコマンドで拡張機能の警告を確認できます。

```sh
journalctl --user -b | grep -F 'Borderless Fullscreen:'
```

### 背景が透けない

端末アプリの設定で背景透過を有効にし、不透明度を 100% 未満にしてください。`command` で透過度を変更した場合は、拡張機能の設定を読み込み直した後、専用の端末を閉じてから呼び出してください。最小化しただけでは変更は反映されません。

### タイトルバーや画面の端に余白が残る

端末アプリの設定でタイトルバーと枠を非表示にします。画面の端に隙間が残る場合は、ウィンドウのサイズを文字単位で調整する設定を無効にしてください。文字とウィンドウの端の間隔は、端末アプリの余白設定で調整します。

小数の表示倍率を使う場合やモニターごとに倍率が異なる場合の表示は、実機では未確認です。

## 使用をやめるには

次のコマンドで拡張機能を無効にします。

```sh
gnome-extensions disable borderless-fullscreen@nejimakidoriiii
```

開いている端末は閉じません。トップバー、ウィンドウの一覧、ショートカットキーは GNOME の通常の動作に戻ります。
