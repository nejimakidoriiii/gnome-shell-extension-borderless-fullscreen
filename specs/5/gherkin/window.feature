Feature: 同じ専用窓で作業を続ける

  Background:
    Given 対象環境で対応アプリの表示設定を済ませている

  @REQ-001
  Scenario: 001 その基準ディレクトリの設定を採用する
    Given 絶対パスの XDG_CONFIG_HOME に有効な設定がある
    When 有効化する
    Then その基準ディレクトリの設定を採用する

  @REQ-002
  Scenario Outline: 002 $HOME/.config 基準の設定を採用する
    Given XDG_CONFIG_HOME が<条件>
    When 有効化する
    Then $HOME/.config 基準の設定を採用する

    Examples:
      | 条件 |
      | 未指定 |
      | 相対 |

  @REQ-003
  Scenario Outline: 003 不正と判定する
    Given <条件> が欠ける
    When 設定を読み込む
    Then 不正と判定する

    Examples:
      | 条件 |
      | shortcut |
      | command |
      | app-id |

  @REQ-004
  Scenario: 004 不正と判定する
    Given command が実行ファイルと引数の配列でない
    When 設定を読み込む
    Then 不正と判定する

  @REQ-005
  Scenario: 005 不正と判定する
    Given command に専用 app-id の指定がない
    When 設定を読み込む
    Then 不正と判定する

  @REQ-006
  Scenario: 006 旧方式で管理しない
    Given app-ids のみの旧設定と一致する普通の窓がある
    When 有効化する
    Then 旧方式で管理しない

  @REQ-007
  Scenario Outline: 007 警告する
    Given <条件>
    When 有効化する
    Then 警告する

    Examples:
      | 条件 |
      | 旧設定のみ |
      | 不正設定 |
      | キー競合 |

  @REQ-008
  Scenario Outline: 008 新規起動しない
    Given <条件>
    When 起動を試みる
    Then 新規起動しない

    Examples:
      | 条件 |
      | 旧設定のみ |
      | 不正設定 |
      | キー競合 |

  @REQ-009
  Scenario Outline: 009 設定を上書きしない
    Given <条件>
    When 有効化する
    Then 設定を上書きしない

    Examples:
      | 条件 |
      | 旧設定のみ |
      | 不正設定 |
      | キー競合 |

  @REQ-010
  Scenario Outline: 010 シェルを介さず配列どおりに実行する
    Given <前提>
    When <操作>
    Then シェルを介さず配列どおりに実行する

    Examples:
      | 前提 | 操作 |
      | 有効な command に空白を含む引数がある | 新規起動する |
      | 有効な command に空白を含む引数がない | 新規起動する |

  @REQ-011
  Scenario Outline: 011 全画面・全ワークスペースを通じて管理する専用窓は最大一つ
    Given <前提>
    When <操作>
    Then 全画面・全ワークスペースを通じて管理する専用窓は最大一つ

    Examples:
      | 前提 | 操作 |
      | 単画面で専用窓がない | キーを通知する |
      | 複数画面で専用窓がある | キーを通知する |
      | 別ワークスペースから同じ専用窓を呼び出せる | キーを通知する |

  @REQ-012
  Scenario Outline: 012 拡張は普通の窓数を制限しない
    Given <前提>
    When <操作>
    Then 拡張は普通の窓数を制限しない

    Examples:
      | 前提 | 操作 |
      | 普通の窓がない | 普通の窓を開く |
      | 普通の窓が一つある | 普通の窓を開く |
      | 普通の窓が二つある | 普通の窓を開く |

  @REQ-013
  Scenario Outline: 013 他窓の位置・サイズ・表示・一覧を直接変更しない
    Given <前提>
    When <操作>
    Then 他窓の位置・サイズ・表示・一覧を直接変更しない

    Examples:
      | 前提 | 操作 |
      | 普通の foot だけがある | 専用窓を呼び出す |
      | 別アプリの窓だけがある | 専用窓を呼び出す |
      | 普通の foot と別アプリがある | 専用窓を呼び出す |
      | 専用窓と普通の窓がある | 専用窓を最小化する |

  @REQ-014
  Scenario: 014 その窓を操作しない
    Given 専用と確認できない候補窓がある
    When キーを通知する
    Then その窓を操作しない

  @REQ-015
  Scenario: 015 追加起動しない
    Given 既存の専用窓の有無が不明
    When キーを通知する
    Then 追加起動しない

  @REQ-016
  Scenario: 016 専用アプリを新規起動して Starting に入る
    Given Idle
    When キーを通知する
    Then 専用アプリを新規起動して Starting に入る

  @REQ-017
  Scenario: 017 Focused になる
    Given Starting で表示先がある
    When 専用窓が現れる
    Then Focused になる

  @REQ-018
  Scenario: 018 再起動せず状態を保つ
    Given Starting
    When キーを再通知する
    Then 再起動せず状態を保つ

  @REQ-019
  Scenario: 019 Minimized になる
    Given Focused
    When キーを通知する
    Then Minimized になる

  @REQ-020
  Scenario Outline: 020 同じ窓を前面の Focused に戻す
    Given <前提>
    When <操作>
    Then 同じ窓を前面の Focused に戻す

    Examples:
      | 前提 | 操作 |
      | Blurred で覆われていない | キーを通知する |
      | Blurred で一部が覆われている | キーを通知する |
      | Blurred で完全に覆われている | キーを通知する |

  @REQ-021
  Scenario: 021 同じ窓を Focused に復元する
    Given Minimized
    When キーを通知する
    Then 同じ窓を Focused に復元する

  @REQ-022
  Scenario: 022 Idle に戻り次回の新規起動が可能になる
    Given Starting
    When 起動失敗が確定する
    Then Idle に戻り次回の新規起動が可能になる

  @REQ-023
  Scenario: 023 Idle に戻り次回の新規起動が可能になる
    Given 専用窓がある
    When 終了を確認する
    Then Idle に戻り次回の新規起動が可能になる

  @REQ-024
  Scenario: 024 警告する
    Given Starting で窓が出ない
    When 起動待ちが続く
    Then 警告する

  @REQ-025
  Scenario: 025 時間だけで再起動しない
    Given Starting で終了も失敗も未確認
    When 時間が経過する
    Then 時間だけで再起動しない

  @REQ-026
  Scenario: 026 通知ごとにその時点の状態に従う
    Given キーを長押ししている
    When GNOME がキー操作を通知する
    Then 通知ごとにその時点の状態に従う

  @REQ-027
  Scenario: 027 次の入力先を GNOME に任せる
    Given Focused
    When 最小化する
    Then 次の入力先を GNOME に任せる

  @REQ-028
  Scenario Outline: 028 押下時にポインターがある画面を表示先に選ぶ
    Given <前提>
    When <操作>
    Then 押下時にポインターがある画面を表示先に選ぶ

    Examples:
      | 前提 | 操作 |
      | Idle でポインターが単画面の主画面にある | キーを通知する |
      | Idle でポインターが複数画面の主画面にある | キーを通知する |
      | Idle でポインターが複数画面の副画面にある | キーを通知する |
      | Minimized でポインターが単画面の主画面にある | キーを通知する |
      | Minimized でポインターが複数画面の主画面にある | キーを通知する |
      | Minimized でポインターが複数画面の副画面にある | キーを通知する |

  @REQ-029
  Scenario: 029 現在の窓の画面を保つ
    Given Blurred でポインターが別画面にある
    When キーを通知する
    Then 現在の窓の画面を保つ

  @REQ-030
  Scenario: 030 窓を追従移動しない
    Given 専用窓が別画面にある
    When ポインターだけを移動する
    Then 窓を追従移動しない

  @REQ-031
  Scenario: 031 現在のワークスペースを変えない
    Given 複数ワークスペースがある
    When キーを通知する
    Then 現在のワークスペースを変えない

  @REQ-032
  Scenario Outline: 032 画面と最小化の有無を保ち現在のワークスペースに追従する
    Given <条件>
    When ワークスペースを切り替える
    Then 画面と最小化の有無を保ち現在のワークスペースに追従する

    Examples:
      | 条件 |
      | Focused |
      | Blurred |
      | Minimized |

  @REQ-033
  Scenario: 033 最小化も矩形変更もせず Blurred になる
    Given Focused
    When 他窓に入力を移す
    Then 最小化も矩形変更もせず Blurred になる

  @REQ-034
  Scenario: 034 通常窓のままで最大化・GNOME 全画面化を使わない
    Given 対応アプリが表示可能
    When 全域に配置する
    Then 通常窓のままで最大化・GNOME 全画面化を使わない

  @REQ-035
  Scenario: 035 装飾・タイトルバー・四辺の余白なしでパネル予約領域を含むモニター全域を覆う
    Given 対応アプリが表示可能
    When 全域に配置する
    Then 装飾・タイトルバー・四辺の余白なしでパネル予約領域を含むモニター全域を覆う

  @REQ-036
  Scenario: 036 作業領域を変えない
    Given パネル予約領域がある
    When 専用窓を操作する
    Then 作業領域を変えない

  @REQ-037
  Scenario: 037 設定ファイルを変更しない
    Given foot の設定ファイルがある
    When 専用窓を操作する
    Then 設定ファイルを変更しない

  @REQ-038
  Scenario: 038 背景透過を変更しない
    Given 背景透過を設定した foot
    When 専用窓を操作する
    Then 背景透過を変更しない

  @REQ-039
  Scenario: 039 端末セッションの全要素を維持する
    Given 作業中の foot
    When 最小化から復元する
    Then 端末セッションの全要素を維持する

  @REQ-040
  Scenario Outline: 040 その間は常に標準トップパネルの描画とマウス操作を停止する
    Given <前提>
    When <操作>
    Then その間は常に標準トップパネルの描画とマウス操作を停止する

    Examples:
      | 前提 | 操作 |
      | 主画面で専用窓を使う | 初期表示で入力を受ける |
      | 主画面で専用窓を使う | 他窓から入力を取り戻す |
      | 主画面で専用窓を使う | Shell 操作後に実入力を取り戻す |
      | 主画面で専用窓を使う | 実入力を保って窓を縮小する |
      | 主画面で専用窓を使う | 縮小した窓で入力を取り戻す |

  @REQ-041
  Scenario: 041 パネルは反応しない
    Given 主画面で専用窓が実際に入力を受ける
    When パネル位置をクリックする
    Then パネルは反応しない

  @REQ-042
  Scenario: 042 専用窓を操作できる
    Given 主画面で入力中の専用窓がパネル位置を覆う
    When その位置でマウス操作する
    Then 専用窓を操作できる

  @REQ-043
  Scenario Outline: 043 標準トップパネルの描画とマウス操作を標準状態に保つか戻す
    Given <前提>
    When <操作>
    Then 標準トップパネルの描画とマウス操作を標準状態に保つか戻す

    Examples:
      | 前提 | 操作 |
      | 主画面で専用窓が実入力を受けている | Overview により主画面での実入力条件が外れる |
      | 主画面で専用窓が実入力を受けている | Application Switcher により主画面での実入力条件が外れる |
      | 主画面で専用窓が実入力を受けている | Window Switcher により主画面での実入力条件が外れる |
      | 主画面で専用窓が実入力を受けている | Shell メニュー により主画面での実入力条件が外れる |
      | 主画面で専用窓が実入力を受けている | 他窓への入力移動 により主画面での実入力条件が外れる |
      | 主画面で専用窓が実入力を受けている | 副画面への移動 により主画面での実入力条件が外れる |
      | 主画面で専用窓が実入力を受けている | 最小化 により主画面での実入力条件が外れる |
      | 専用窓が未起動 | 副画面で初期表示して入力を受ける |
      | 副画面で専用窓を表示中 | 専用窓が入力を取り戻す |

  @REQ-044
  Scenario: 044 三一覧のすべてで専用窓だけを除外する
    Given 専用窓と普通の foot がある
    When 任意の方法で専用窓を最小化する
    Then 三一覧のすべてで専用窓だけを除外する

  @REQ-045
  Scenario: 045 三一覧で専用窓を除外しない
    Given 専用窓が Minimized
    When 専用窓を復元する
    Then 三一覧で専用窓を除外しない

  @REQ-046
  Scenario: 046 端末を閉じない
    Given 専用窓がある
    When 無効化する
    Then 端末を閉じない

  @REQ-047
  Scenario: 047 パネルと一覧を標準に戻す
    Given パネル抑止中または一覧除外中
    When 無効化する
    Then パネルと一覧を標準に戻す

  @REQ-048
  Scenario: 048 その窓を引き継ぐ
    Given 無効化中も同じ専用窓がある
    When 再有効化する
    Then その窓を引き継ぐ

  @REQ-049
  Scenario: 049 新しいキーが直ちに使える
    Given 無効化中に有効なキーを変更した
    When 再有効化する
    Then 新しいキーが直ちに使える

  @REQ-050
  Scenario: 050 変更した組は次の新規起動から使う
    Given 専用窓を残し command と ID を変更した
    When 再有効化する
    Then 変更した組は次の新規起動から使う

  @REQ-051
  Scenario Outline: 051 操作を妨げず一時的なずれ・最大化・左右配置を許す
    Given 表示中
    When <条件> を行う
    Then 操作を妨げず一時的なずれ・最大化・左右配置を許す

    Examples:
      | 条件 |
      | 手動移動 |
      | サイズ変更 |
      | Super＋上 |
      | Super＋下 |
      | 最大化後の Super＋下による解除 |
      | Super＋左 |
      | Super＋右 |

  @REQ-052
  Scenario: 052 移動後の画面で通常窓の全域表示に直す
    Given 手動変更後の Blurred
    When キーを通知する
    Then 移動後の画面で通常窓の全域表示に直す

  @REQ-053
  Scenario: 053 押下時の画面で通常窓の全域表示に直す
    Given 手動変更後の Minimized
    When キーを通知する
    Then 押下時の画面で通常窓の全域表示に直す

  @REQ-054
  Scenario: 054 GNOME が表示した画面で通常窓の全域表示に直す
    Given Minimized
    When キー以外で復元する
    Then GNOME が表示した画面で通常窓の全域表示に直す

  @REQ-055
  Scenario Outline: 055 新しい寸法に合わせて全域に再配置する
    Given 専用窓を表示中
    When <条件> を変更する
    Then 新しい寸法に合わせて全域に再配置する

    Examples:
      | 条件 |
      | 解像度 |
      | 倍率 |

  @REQ-056
  Scenario Outline: 056 現在の主画面を代替先にする
    Given <条件> で他画面が残る
    When 表示先が消える
    Then 現在の主画面を代替先にする

    Examples:
      | 条件 |
      | Starting |
      | Focused |
      | Blurred |

  @REQ-057
  Scenario: 057 主画面への代替を行わない
    Given 表示先が残る
    When 他画面を外す
    Then 主画面への代替を行わない

  @REQ-058
  Scenario Outline: 058 画面接続を待つ
    Given <条件>
    When 最後の画面を外す
    Then 画面接続を待つ

    Examples:
      | 条件 |
      | Starting |
      | Focused |
      | Blurred |

  @REQ-059
  Scenario: 059 現在の主画面を表示先にする
    Given 画面接続待ち
    When 画面を接続する
    Then 現在の主画面を表示先にする

  @REQ-060
  Scenario: 060 勝手に復元しない
    Given Minimized
    When 画面構成を変える
    Then 勝手に復元しない
