Feature: 主画面で端末に入力するときのトップバー

  @REQ-001 @REQ-002 @REQ-003 @REQ-004 @REQ-007
  Scenario Outline: 登録で選ぶ
    Given 主画面で通常表示の <名前> が入力先で登録は <登録> である
    When 拡張を有効にする
    Then <結果>
    Examples:
      | 名前       | 登録               | 結果                         |
      | foot       | 初期値             | 端末が主画面を覆いバーが隠れる |
      | footclient | 初期値             | 配置は変わらずバーは標準       |
      | foot       | 空                 | 配置は変わらずバーは標準       |
      | foot       | foot と foot       | 単独登録と同じ配置と非表示になる |
      | foot       | foot と footclient | 端末が主画面を覆いバーが隠れる |
      | footclient | foot と footclient | 端末が主画面を覆いバーが隠れる |

  @REQ-005
  Scenario: 登録変更を保留する
    Given 初期登録で対象の foot に入力中である
    When 登録を空にする
    Then バーは隠れたままになる

  @REQ-005 @REQ-010
  Scenario: 再有効化で読み直す
    Given 登録を空に変更し主画面の通常表示の foot に入力中である
    When 拡張を再有効化する
    Then バーは標準になる

  @REQ-006
  Scenario: 設定画面の範囲
    Given 拡張を導入済みである
    When 利用可能な設定画面を調べる
    Then この拡張専用の画面はない

  @REQ-008 @REQ-009
  Scenario Outline: 初期配置から外す
    Given 初期登録で <状態> の foot が入力先である
    When 拡張を有効にする
    Then 表示状態と配置は変わらずバーは標準になる
    Examples:
      | 状態 |
      | 副画面で通常表示 |
      | 主画面で全画面 |
      | 主画面で左分割 |
      | 主画面で右分割 |

  @REQ-010 @REQ-011 @REQ-012 @REQ-013 @REQ-015
  Scenario Outline: 主画面を覆う
    Given 初期登録で主画面の拡大率が <倍率> である
    When <契機>
    Then foot は最大化されず主画面全体を覆い上端に空白もタイトルバーもない
    Examples:
      | 倍率 | 契機 |
      | 100% | 通常表示の foot がある状態で有効にする |
      | 125% | 最大化した foot がある状態で有効にする |
      | 100% | 有効化済みの状態で通常表示の foot を開く |
      | 125% | 有効化済みの状態で最大化した foot を開く |

  @REQ-014
  Scenario: 上端を操作する
    Given 対象の foot に入力中である
    When 元のバーの範囲で上端をクリックする
    Then バーではなく端末がクリックを受ける

  @REQ-016 @REQ-017 @REQ-018
  Scenario: 背景だけが透ける
    Given 背景透過を指定した foot の背後に動く模様がある
    When 主画面で対象の foot に入力する
    Then 上端を含む全域で設定どおり背景に模様の動きが透け、文字は一律に半透明にならない

  @REQ-019
  Scenario: 必要な設定を読む
    Given foot 側で必要と確認された設定がある
    When 利用者向け手順書を読む
    Then 確認された設定が記載されている

  @REQ-020
  Scenario: 設定を保護する
    Given foot の設定ファイルがある
    When 拡張で端末を制御する
    Then 拡張による設定ファイルの書き換えはない

  @REQ-021 @REQ-022 @REQ-023 @REQ-024 @REQ-025 @REQ-026 @REQ-007 @REQ-008
  Scenario Outline: 入力先だけを移す
    Given 初期配置後で入力先は <元> である
    When 入力先だけを <先> に移す
    Then バーは <結果>
    And 途中も作業領域、全ウィンドウの位置とサイズ、各端末の行数と列数は一度も変わらない
    Examples:
      | 元 | 先 | 結果 |
      | 最大化した未登録の Firefox | 対象 A | 隠れる |
      | 対象 A | 対象 B | 隠れる |
      | 対象 B | 最大化した未登録の Firefox | 標準になる |
      | 対象 A | 副画面の foot | 標準になる |
      | 対象 A | 全画面の未登録アプリ | 標準で強制表示されない |

  @REQ-021
  Scenario: 背後で開く
    Given 未登録の Firefox に入力中である
    When 候補を背後で開く
    Then バーは標準のままである

  @REQ-026 @REQ-027 @REQ-030
  Scenario Outline: 標準に戻す
    Given 唯一の対象に入力中である
    When <終了>
    Then バーの表示と入力が標準になる
    Examples:
      | 終了 |
      | 入力先がなくなる |
      | 対象を閉じる |
      | 拡張を停止する |
      | 拡張を無効化する |

  @REQ-028
  Scenario Outline: 手動操作を優先する
    Given 適用後に利用者が <操作> した端末がある
    When 再有効化も閉じる操作もせずその端末に入力先を戻す
    Then 手動の配置を保ちバーは標準になる
    Examples:
      | 操作 |
      | 移動 |
      | 拡大 |
      | 縮小 |
      | 最大化 |

  @REQ-029 @REQ-030
  Scenario Outline: 画面変更後は停止する
    Given 制御中に <変更> を変更した
    When 再有効化せず主画面に通常表示の登録端末を開いて入力する
    Then 拡張は配置を変更せずバーは標準になる
    Examples:
      | 変更 |
      | 画面構成 |
      | 主画面 |
      | 解像度 |
      | 拡大率 |

  @REQ-031
  Scenario: 元の配置を復元しない
    Given 最大化を解除して初期配置した対象がある
    When 拡張を無効化する
    Then 直前の位置とサイズを保ち最大化に戻らない
