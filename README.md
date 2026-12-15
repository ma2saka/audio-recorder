# 音声レコーダー

ブラウザでマイク音声を録音し、端末内のIndexedDBまたはOPFSに保存します。音声はサーバーへ送信しません。

「新しい録音の保存先」で選択した保存先を次回も使います。初期値はIndexedDBです。切り替えても既存の録音は移動しません。一覧には両方の録音を新しい順に表示し、録音ごとに保存先を記載します。使用できない保存先は選択できません。

## 使い方

1. [録音ページ](https://ma2saka.github.io/audio-recorder/)をHTTPSで開きます。
2. 「録音する」を押し、マイクの使用を許可します。
3. 「停止して保存」を押すか、3分待ちます。
4. 一覧で録音を再生します。ページを再読み込みすると保存を確認できます。

AndroidではWebM/Opusを優先し、非対応の場合はOgg/Opusを試します。Mobile SafariではWebM/Opusを使います。iOS/iPadOSはSafari 18.4以降が対象です。ブラウザ名だけで対応を決めず、`MediaRecorder.isTypeSupported()`でOpus録音の対応を確認します。AACへの変換やフォールバックはありません。

会話・音声メモ向けにモノラル、24 kbpsを指定します。圧縮率と音質の妥協点としての設定であり、最低ビットレートではありません。ビットレートとチャンネル数はブラウザへの指定値で、実際の結果は端末によって異なる場合があります。24 kbpsで3分間録音した音声は、コンテナの情報を除き約540 KBです。

## 保存容量

ページを開いたときと保存後に、録音ファイルの合計サイズと、同じオリジン全体の使用量・上限を更新します。1 KBは1,000バイトです。[StorageManager.estimate()](https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/estimate) の値はブラウザによる見積もりで、録音専用の容量ではありません。見積もりを取得できない場合も録音ファイルの合計は表示します。

## バックグラウンド録音

別アプリへの切り替えや画面ロック時も録音の継続を試みます。ただしOSやブラウザがマイク、音声データの通知、タイマーを停止・遅延する場合があります。3分での自動停止が遅れた場合は、ページを再表示した時点で停止・保存します。厳密な3分以内への切り詰めは行いません。一覧の「経過」は開始から停止までの時間で、音声が途切れず収録された長さを保証しません。

どちらの保存先でも録音停止後に保存します。保存に失敗すると保存先とエラーの詳細を表示します。ページを閉じたり再読み込みしたりすると未保存の音声が失われます。そのまま「保存を再試行」を押してください。別の保存先を選んでから再試行することもできます。

保存先は同じ端末・ブラウザ・オリジン内です。別のブラウザへの同期はありません。ブラウザのデータ消去やストレージの自動解放で録音が消える場合があります。

## GitHub Pages

ビルドは不要です。[Pages設定](https://github.com/ma2saka/audio-recorder/settings/pages)で `Deploy from a branch` → `main` → `/ (root)` を選びます。`index.html`、`style.css`、`src/`がページの実体です。相対パスなのでリポジトリ名を含むURLでも動作します。

## 開発・確認

Node.js 22.6以降とPythonを使用します。

```sh
npm ci
npm run typecheck
npm run lint
npm test
python3 -m http.server 8000 --bind 127.0.0.1
# http://localhost:8000 を開く
```

ブラウザの自動テストは、PlaywrightのChromium導入済み環境で実行します。

```sh
uv run tests/browser.py
```

自動テストは疑似マイクによる録音・再生、再読み込み後の復元、時計を進めた3分停止、保存失敗後の再試行、マイク拒否、User-Agentごとの表示を確認します。Android/Safariの実機テストの代わりにはなりません。

実機では、前景で3分録音、別アプリへ切り替えて3分後に復帰、画面をロックして3分後に復帰の3通りを試し、録音音声と保存結果を確認してください。

## 参考

- [Safari 18.4のMediaRecorder WebM/Opus対応](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/)
- [MediaRecorderのデータ通知とモバイル端末の制約](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/dataavailable_event)
- [ビットレート指定と実際の値](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/audioBitsPerSecond)
