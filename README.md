# 文字が落ちるポスター工房

言葉を入れると、巨大な文字が物理演算で落ちて積み重なります。
文字を掴んで投げる、空きをタップで弾く、重力の向き（下・右・上・左）と
配色（紙と朱／墨と紙／深緑と生成り／群青と白）を切り替えて、
気に入った瞬間をPNGで保存できます。

- 操作部品は React + Glisse の Liquid Glass（画面下部固定）
- 物理は matter-js、アイコンは Lucide
- ソースは `web/`、ビルド成果物はリポジトリ直下（GitHub Pages が main / root を配信）

## 開発

```sh
cd web
npm install
npm run dev    # 開発サーバー
npm run build  # 成果物をリポジトリ直下へ出力
```
