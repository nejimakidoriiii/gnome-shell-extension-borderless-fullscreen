Feature: 専用窓と標準操作
  @REQ-001 @REQ-003
  Scenario: 同一IDの共存
    Given Enabled で同一アプリ・同一IDの Dedicated と Ordinary が表示中
    When 五一覧で窓を探す
    Then Dedicated だけが除外され Ordinary は標準どおり表示・選択できる

  @REQ-002
  Scenario Outline: 一覧からの除外
    Given Enabled で Dedicated を起動する準備がある
    When 起動から入力先の往復、最小化、復元までを通して <一覧> を観察する
    Then Starting でアプリIDと所有権がそろう前の表示・選択は許容するが必須ではない
    And アプリIDと所有権がそろった時点から既に開いている <一覧> も含めて Dedicated 由来の表示・候補・選択先がない
    And Starting の残り、Focused、Blurred、Minimizing、Minimized、Restoring のどの瞬間にも除外が途切れない
    Examples:
      | 一覧 |
      | Dash の実行中アイコン |
      | 中央のウィンドウプレビュー |
      | 上部のワークスペース縮小表示 |
      | アプリスイッチャー |
      | 窓スイッチャー |

  @REQ-004
  Scenario: 固定登録
    Given Enabled でお気に入りに登録済みのアプリがある
    When その Dedicated を起動する
    Then 固定登録は変わらない

  @REQ-005
  Scenario: 標準復帰
    Given Enabled で Dedicated がある
    When 拡張を無効にする
    Then 一覧と五操作は GNOME 標準に戻る

  @REQ-006
  Scenario: 引継ぎ
    Given 無効化前の Dedicated が残っている
    When 再び Enabled にする
    Then 判別済みの同じ窓が再有効化時から既に開いている五一覧も含めて除外される
    And Focused では五操作も再び制限される

  @REQ-007 @REQ-008 @REQ-009
  Scenario Outline: 五操作の遮断
    Given Enabled で foot の Dedicated が Focused
    When <割当>を押す
    Then 位置・大きさ・最大化・左右配置の状態は変わらない
    And アプリに操作キーの押下通知が届かず端末内にも入力されない
    Examples:
      | 割当 |
      | 標準の最大化キー Super＋上 |
      | 標準の最大化解除キー Super＋下 |
      | 標準の最大化解除キー Alt＋F5 |
      | 標準の最大化切替キー Alt＋F10 |
      | 標準の左配置キー Super＋左 |
      | 標準の右配置キー Super＋右 |
      | 変更後の最大化キー |
      | 変更後の最大化解除キー |
      | 変更後の最大化切替キー |
      | 変更後の左配置キー |
      | 変更後の右配置キー |

  @REQ-010
  Scenario: 別機能
    Given Enabled で Dedicated が Focused で Super＋左は別機能に割り当て済み
    When Super＋左を押す
    Then 別機能が標準どおり動く

  @REQ-011
  Scenario: 専用最小化
    Given Enabled で Dedicated が Focused
    When 専用キーを押す
    Then その窓が Minimizing を経て Minimized になる

  @REQ-012
  Scenario: 専用復元
    Given Enabled で Dedicated が Minimized
    When 専用キーを押す
    Then 同じ窓が Restoring を経て再表示される

  @REQ-013
  Scenario: 防げる最小化
    Given Enabled で表示中の Dedicated に本体変更なしで防げる他経路の最小化がある
    When その操作を試す
    Then Dedicated は最小化されない

  @REQ-014
  Scenario: 残る操作
    Given 他経路で最小化できる操作が残った
    When 作業報告を読む
    Then 残る操作と防げない理由が分かる

  @REQ-015
  Scenario: 標準復元
    Given Enabled で Dedicated が Minimized
    When GNOME から専用キー以外で復元する
    Then GNOME の選んだ表示先に戻る

  @REQ-016
  Scenario: 入力先変更
    Given Enabled で主画面の Dedicated が Focused
    When Ordinary に入力先を移す
    Then 通常窓の操作と入力は標準どおりでパネルが戻り Dedicated の配置は変わらない

  @REQ-017 @REQ-018 @REQ-019
  Scenario: 記録廃止
    Given 実装後のリポジトリからルートの検証記録が削除された
    When README から試験手順をたどって検証する
    Then ルート記録への参照も依存も再作成もない
    And 試験手順と仕様別の verification.md が残る

  @REQ-020
  Scenario: 結果報告
    Given 実装の検証を終えた
    When TAKT の作業報告を読む
    Then 結果と限界が分かる
