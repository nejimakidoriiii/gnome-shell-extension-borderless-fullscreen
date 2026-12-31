# 変更履歴

Borderless Fullscreen の主な変更を記録します。

形式は [Keep a Changelog 1.1.0](https://keepachangelog.com/ja/1.1.0/) に準拠し、バージョン番号は [Semantic Versioning 2.0.0](https://semver.org/lang/ja/) に従います。

## [Unreleased]

## [0.0.1] - 2026-12-31

初回リリースです。対象環境は Debian 13 の GNOME Shell 48、Mutter 48.7、Wayland です。

### Added

- 端末アプリで設定した背景の透過度を保ったまま、枠のない端末を画面いっぱいに表示できます。
- ひとつのショートカットキーで専用の端末を起動、最小化、再表示できます。最小化しても実行中のコマンドは止まりません。
- 別のモニターやワークスペースからも同じ端末を呼び出せます。
- `config.json` でショートカットキー、端末の起動コマンド、専用のアプリ ID を指定できます。
- メインモニターで専用の端末に入力している間だけ、GNOME のトップバーが隠れます。
- 専用の端末は、アクティビティ画面のプレビュー、Dash の実行中アプリ、Alt+Tab などの切り替え一覧には表示されません。
- 専用の端末に入力している間は、最大化、最大化の解除、左右への分割配置のショートカットキーが無効になります。

[Unreleased]: https://github.com/nejimakidoriiii/gnome-shell-extension-borderless-fullscreen/compare/v0.0.1...HEAD
[0.0.1]: https://github.com/nejimakidoriiii/gnome-shell-extension-borderless-fullscreen/releases/tag/v0.0.1
