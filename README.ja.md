# 教員論文棚卸しツール（デスクトップ版）

[繁體中文](README.md) | [English](README.en.md) | **日本語** | [한국어](README.ko.md) | [Español](README.es.md)

Web of Science を使って、教員の年間論文数と掲載ジャーナルの質を点検するデスクトップアプリです。画面はウェブ版と同じです。さらに、アプリ内で自分の Web of Science Starter API キーを入力すれば、ターミナルを使わずにデータを直接取得できます。

**表示言語**：アプリ左下のセレクターで 繁體中文／English／日本語／한국어／Español を切り替えられます（初期値は繁体字中国語、選択は記憶されます）。ヘルプとよくある質問、AI 用プロンプト文書は繁体字中国語のままです。氏名や所属などのユーザーデータは翻訳されません。

**翻訳に関する免責事項**：英語・日本語・韓国語・スペイン語の画面の翻訳は AI の支援で作成されたもので、ネイティブによる確認を受けていません。参考用であり、正確性は保証されません。繁体字中国語の原文と異なる場合は原文が優先されます。繁体字中国語以外を選ぶと、アプリとレポートにこの注意書きが表示されます。

**初めて使うとき**：ステップ 1 の「サンプルデータを読み込む」で、架空の名簿と論文データを使って 5 分ほどで全体の流れを体験できます。手動確認ではショートカット（↑↓ 移動、Y 本人、N 本人ではない、U 解除）と一括設定が使え、レポートからは「計算条件」と 50 件の「抽出チェック表」（誤判定率の推定用）を出力できます。レポートは学科順・論文数順・Q1+Q2 比率順に並べ替えられ（集計表 CSV と PDF は現在の順序に従います）、ワンクリックでダッシュボードを PDF 出力できます。教員の氏名をクリックすると、その教員について取得した全論文（集計対象外を含む）が展開され、それぞれに「WoS で開く」リンクが付きます（インターネット接続と WoS の利用権が必要です）。

**制作**：中国医薬大学（台湾）医学院　医療情報学科 3年甲組 江桂宏（Chiang Kuei-Hung）、医学科 2年乙組 葉睿穎（Yeh Jui-Ying）、医学科 5年乙組 李昆樺（Li Kun-Hua）　2026/11

> 免責事項：本ツールは教員名と所属住所により Web of Science のデータを自動照合するため、漏れや誤判定（同姓同名、綴りの違い、署名の不備など）が生じることがあります。数値は内部参考用です。正式に使用する前に必ず人手で確認してください。ジャーナルの分位と JIF は Clarivate の公式データが基準です。本ツールは学生が作成した非公式のもので、中国医薬大学や Clarivate の見解を示すものではありません。

## 主な機能
- 8 ステップのガイド付きワークフロー：点検範囲 → 教員名簿 → 英語氏名 → WoS データ → 照合 → ジャーナルの質 → 手動確認 → レポート
- Web of Science コアコレクションの Article と Review を取得。アプリ内の Starter API で取得するか、WoS のウェブサイトからエクスポートしたファイル（.xls、.xlsx、.csv、.txt）を取り込めます
- 著者名と所属機関で論文を教員に自動照合し、同姓同名の可能性がある著者には確認用の印を付けます
- 各ジャーナルのジャーナルインパクトファクター（JIF）と JCR 四分位（Q1〜Q4）を付与。JCR の公式エクスポートを取り込めば、内蔵データを置き換えられます
- 教員別の集計表、論文ごとの一覧、ジャーナル対照表を CSV で出力でき、レポートを学科順・論文数順・Q1+Q2 比率順に並べ替え、ダッシュボード全体を A4 横向きの PDF として直接出力できます
- データはすべて利用者のパソコン内にとどまります。プロジェクトは .json ファイルとして保存でき、Mac と Windows のどちらでも開けます

## 最新版のダウンロード

| お使いのパソコン | ダウンロード |
|---|---|
| Windows 10／11 | [**Windows インストーラー**](https://github.com/johnsoncg06/teacher-pub-audit/releases/latest/download/TeacherPubAudit_Windows_Setup.exe) |
| Mac（Apple シリコン、M1 以降） | [**Mac（Apple シリコン）.dmg**](https://github.com/johnsoncg06/teacher-pub-audit/releases/latest/download/TeacherPubAudit_Mac_AppleSilicon.dmg) |
| Mac（Intel プロセッサ） | [**Mac（Intel）.dmg**](https://github.com/johnsoncg06/teacher-pub-audit/releases/latest/download/TeacherPubAudit_Mac_Intel.dmg) |
| 使用説明書 | [**図解使用説明書 PDF**（繁体字中国語）](https://github.com/johnsoncg06/teacher-pub-audit/releases/latest/download/TeacherPubAudit_Manual_zh-TW.pdf) |

Mac のチップが分からない場合：アップルメニュー →「このMacについて」を開き、「チップ」が Apple M で始まれば Apple シリコン版、「プロセッサ」が Intel なら Intel 版を選んでください。すべてのバージョンと更新履歴は [Releases](https://github.com/johnsoncg06/teacher-pub-audit/releases) をご覧ください。

更新履歴：[CHANGELOG.md](CHANGELOG.md)（繁体字中国語）

## 使用説明書

- [**図解使用説明書をオンラインで読む**](docs/%E6%95%99%E5%B8%AB%E8%AB%96%E6%96%87%E7%9B%A4%E9%BB%9E%E5%B7%A5%E5%85%B7_%E5%9C%96%E8%A7%A3%E4%BD%BF%E7%94%A8%E8%AA%AA%E6%98%8E%E6%9B%B8.pdf)（PDF、35 ページ、GitHub 上でそのまま開けます。繁体字中国語）
- [**説明書 PDF をダウンロード**](https://github.com/johnsoncg06/teacher-pub-audit/releases/latest/download/TeacherPubAudit_Manual_zh-TW.pdf)（最新版のリリースに同梱）
- アプリ内の「説明與常見問題」（ヘルプと FAQ。⌘? または Ctrl+?、F1）から、同じ内容を検索できます

説明書には、インストールと起動、8 つの操作ステップの図解、WoS アカウントと Starter API キーの申請方法、データ取得の 2 つの方法（アプリ内の API またはウェブからのエクスポート）、レポート項目の説明、データの保存先、更新と削除の方法、63 件のよくある質問を収録しています。現在は繁体字中国語版のみです。

**操作の流れ**

| ステップ | 内容 |
|---|---|
| 1 点検範囲 | 大学、学部、年度、文献タイプを設定（既定は Article と Review） |
| 2 教員名簿 | 名簿を取り込む（.xlsx、.xls、.csv） |
| 3 英語氏名 | 各教員の英語氏名と検索用の表記を確認 |
| 4 WoS データ | アプリ内で API キーを入力して取得、または WoS のエクスポートファイルを取り込む |
| 5 照合 | 著者と所属機関で自動照合し、同姓同名の可能性がある著者に印を付ける |
| 6 ジャーナルの質 | ISSN で JIF と JCR 四分位（Q1〜Q4）を付与。JCR 公式ファイルの取り込みも可能 |
| 7 手動確認 | 印の付いた論文が本人のものかを 1 件ずつ確認 |
| 8 レポート | 学科順／論文数順／Q1+Q2 比率順で並べ替え。氏名をクリックすると取得した全論文を展開し WoS へのリンクを表示。集計表・論文一覧・ジャーナル対照表・計算条件・抽出チェック表、またはダッシュボード全体を PDF で出力 |

## ソースからのビルド（開発者向け）
アプリ関連のファイルを `main` にプッシュすると、GitHub Actions が自動でビルドし、Releases に公開します。
- `TeacherPubAudit-Windows`：Windows インストーラー（教師論文盤點工具_安裝程式.exe）
- `TeacherPubAudit-macOS-AppleSilicon`：Apple シリコン（M シリーズ）搭載 Mac 用の .dmg
- `TeacherPubAudit-macOS-Intel`：Intel Mac 用の .dmg
- 注意：開発者モードを有効にするか、強制的にインストールが必要な場合があります。

各ビルドのファイルは、**Actions** → 該当する「編譯桌面版」（デスクトップ版ビルド）の実行 → **Artifacts** からも取得できます。

ビルドのたびに、パッケージ化したアプリに対して自動セルフテスト（ウィンドウ部品、キーチェーンへのアクセス、HTTPS 接続、画面の起動）を実行し、Windows 版は Microsoft Defender でスキャンします。いずれかのチェックに失敗したビルドからは、インストーラーは生成されません。

## 初回起動（未署名アプリ）
- **Windows**：「Windows によって PC が保護されました」と表示されたら、「詳細情報」→「実行」をクリックします。インストールに管理者権限は不要です。それでも Windows セキュリティにブロックされる場合は、Windows セキュリティ → ウイルスと脅威の防止 → 保護の履歴 → 該当の項目を選択 →「許可」の順に進みます。
- **macOS**：アプリを「アプリケーション」へドラッグしたあと、初回のみアプリを右クリックして「開く」→「開く」を選びます。それでもブロックされる場合は、システム設定 →「プライバシーとセキュリティ」→ 下部の「このまま開く」をクリックします。

## ファイル構成
- `main.py`：デスクトップ用シェル（pywebview）。WoS Starter API の呼び出しと、API キーの OS 標準の安全な保管領域（Windows 資格情報マネージャー／macOS キーチェーン）への保存を担当します。
- `app.html`：アプリの画面（ウェブ版と同じ。アプリのソースから生成）。
- `setup.iss`：Windows インストーラーの設定（Inno Setup）。
- `version_info.txt`：Windows 実行ファイルに埋め込むバージョン情報。
- `docs/`：図解使用説明書（PDF）。
- `.github/workflows/build.yml`：自動ビルドの設定。

API キーは、利用者のパソコン内の OS 標準の安全な保管領域にのみ保存されます。ファイルへの書き込みやアップロードは行いません。

## データの出典
論文データは Clarivate の Web of Science コアコレクションから取得します。利用者ごとに自分の Web of Science Starter API キー（Free Institutional Member Plan）が必要です。内蔵のジャーナル品質データは GitHub プロジェクト suqingdong/impact_factor に由来し、公式のデータではありません。公式のレポートには、所属機関の JCR データをご使用ください。
