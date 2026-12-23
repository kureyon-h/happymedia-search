# 情報誌スケジュール検索

住所または媒体名から、配布される地域情報誌と、直近3か月分の申込締切・校了日・発行日・料金を調べるサイト。

- `site/` … サイト本体（`index.html` `search.js` `export.js` `data.json`）。静的ファイルだけで動く。
- `build.py` … カレンダーのExcelとエリアガイドのPDFから `site/data.json` を作る。変わった日付は `reports/diff.md` に出る。
- `config/` … 料金表、カレンダーとエリアガイドの媒体名の対応表、配布地域の上書き。
- `tests/` … `python tests/run.py` で全テストを実行（元のExcelとPDFが `data/source/` に必要）。

## 更新

```
python -I -B -X utf8 build.py --excel <カレンダー.xlsx> --guide <エリアガイド.pdf>
python -I -B -X utf8 tests/run.py
```

元のExcelとPDFはこのリポジトリに含めない。

公開先: https://kureyon-h.github.io/happymedia-search/ （main に push すると `site/` が自動で反映される）
