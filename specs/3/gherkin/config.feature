Feature: JSON による登録と配布

  @REQ-001 @REQ-002 @REQ-003
  Scenario Outline: 参照先
    Given XDG_CONFIG_HOME は <指定> で、<基準> の下だけに利用者が foot を登録している
    When 拡張を有効化する（enable）
    Then <基準> の下の gnome-shell-extension-borderless-fullscreen/config.json だけが一度読まれる

    Examples:
      | 指定 | 基準 |
      | 絶対パス /cfg | /cfg |
      | 未設定 | $HOME/.config |
      | 空 | $HOME/.config |
      | 相対パス cfg | $HOME/.config |

  @REQ-003 @REQ-004 @REQ-007
  Scenario: 編集直後
    Given foot だけを登録して有効化した拡張に対し、ファイル監視と読み取りを観測している
    When 利用者が登録を other だけに変更する（edit）
    Then 監視要求も再読込もなく、新しい主画面の通常窓では foot だけが対象になる

  @REQ-003 @REQ-004
  Scenario: 再有効化
    Given foot から other に編集済みで、拡張は無効（disable）である
    When 拡張を有効化する（enable）
    Then 設定が一度読まれ、主画面の通常窓では other だけが対象になる

  @REQ-005 @REQ-006
  Scenario Outline: ファイル保全
    Given 設定ファイルは <状態> である
    When 拡張を有効化する
    Then 拡張による作成も書き込みもなく <状態> のままである

    Examples:
      | 状態 |
      | 存在しない |
      | 利用者が保存した元の内容 |

  @REQ-009 @REQ-010 @REQ-011 @REQ-012
  Scenario: 完全一致
    Given 設定は {"app-ids":[""," A "," A ","other"],"unknown":["foot"]} である
    When 拡張を有効化する
    Then 主画面の通常窓で ID が "" と " A " と "other" の窓は各一回配置される
    And "A" と " a " と "foot" の窓は対象外になる

  @REQ-013 @REQ-014
  Scenario: 空配列
    Given 設定は {"app-ids":[]}（Empty）である
    When 拡張を有効化する（enable）
    Then 設定の警告はなく全窓が対象外になる

  @REQ-015 @REQ-016
  Scenario Outline: 失敗時の除外
    Given 前回は other が登録され、今回の設定は <原因>（Invalid）である
    When 拡張を有効化する（enable）
    Then 設定の警告が記録され、この回は other と foot と sample を含む全窓が対象外になる

    Examples:
      | 原因 |
      | ファイルなし |
      | 読み取り失敗 |
      | 構文不正の { |
      | ルートが [] |
      | 必須キーのない {} |
      | {"app-ids":"foot"} |
      | {"app-ids":["sample",null]} |

  @REQ-008 @REQ-017 @REQ-018 @REQ-027 @REQ-028
  Scenario: 配布内容
    Given JSON 版の配布物がある
    When 導入者が収録内容を確認する
    Then 拡張専用 schema も metadata の参照も設定画面も移行ツールもない
    And 対応環境は Debian 13、GNOME Shell 48、Mutter 48.7、Wayland のままである

  @REQ-019 @REQ-020
  Scenario: 専用 schema なしの導入
    Given 拡張専用 schema のない環境である
    When 導入から検査・試験までの手順を実行する
    Then 専用 schema のコンパイルなしで導入と JSON を使った試験が完了する

  @REQ-021 @REQ-022 @REQ-026
  Scenario: 利用案内
    Given JSON 版の利用者向け資料がある
    When 導入者が資料を読む
    Then README に JSON の導入・設定方法があり旧設定の説明はない
    And 移行手順は提供されていない

  @REQ-023 @REQ-024 @REQ-025
  Scenario: 旧設定の保持
    Given 旧設定には foot が登録され JSON は存在しない
    When 拡張を有効化する
    Then 旧設定の読み取りも削除も JSON への移行もない

  @REQ-029 @REQ-030
  Scenario: 制御の維持
    Given 主画面の通常窓のうち foot だけが JSON で登録されている
    When 拡張を有効化する
    Then foot だけが主画面全域に配置される
    And その窓へのキー入力中だけトップバーの描画とポインター入力が抑止される

  @REQ-031 @REQ-032
  Scenario Outline: 必須試験の判定
    Given make docker-build の後に make docker-test を実行した
    When Debian 13 コンテナでの make test の必須項目が <結果> と報告される
    Then 必須試験の判定は <判定> となる

    Examples:
      | 結果 | 判定 |
      | 全件実行して成功 | 合格 |
      | 一件失敗 | 合格ではない |
      | 一件未実施 | 合格ではない |

  @REQ-033 @REQ-034 @REQ-035
  Scenario: 実機未検証
    Given 必須検証は成功し人手だけで確認できる実機項目は未実施である
    When 検証者が結果を報告する
    Then 実機は未検証と明記され、確認手順と未確認範囲が分かる
    And 実機未検証だけでは不合格にならない
