const { Client, GatewayIntentBits } = require('discord.js');
const fetch = require('node-fetch');
require('dotenv').config();

// 環境変数チェック
if (!process.env.DISCORD_TOKEN) {
  console.error('エラー: DISCORD_TOKEN が設定されていません');
  process.exit(1);
}

// Discordクライアント初期化
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // 必須
  ],
});

// 重複投稿防止用（メモリキャッシュ）
const processedUrls = new Set();
const CACHE_LIMIT = 1000; // 最大保存数

// X URLの正規表現
const X_URL_REGEX = /https?:\/\/(twitter\.com|x\.com)\/\w+\/status\/(\d+)/g;

// Bot起動時
client.once('ready', () => {
  console.log(`✅ Bot起動: ${client.user.tag}`);
});

// メッセージ受信時
client.on('messageCreate', async (message) => {
  // Bot自身のメッセージは無視（無限ループ防止）
  if (message.author.bot) return;

  // X URLを抽出
  const urls = [...message.content.matchAll(X_URL_REGEX)];
  if (urls.length === 0) return;

  // 処理成功フラグ
  let anySuccess = false;

  for (const match of urls) {
    const originalUrl = match[0];
    const tweetId = match[2];

    // 重複チェック
    if (processedUrls.has(tweetId)) {
      console.log(`⏭️  重複スキップ: ${tweetId}`);
      continue;
    }

    try {
      // fxtwitter APIで投稿データ取得
      const apiUrl = `https://api.fxtwitter.com/status/${tweetId}`;
      const response = await fetch(apiUrl);
      
      if (!response.ok) {
        console.error(`❌ API取得失敗: ${response.status}`);
        continue;
      }

      const data = await response.json();
      
      // 本文テキスト抽出
      const text = data?.tweet?.text;
      
      if (!text) {
        console.log(`⚠️  本文なし: ${tweetId}`);
        continue;
      }

      // 引用RT・リプライ除外（テキストに"RT @"や"@"から始まる場合）
      if (text.startsWith('RT @')) {
        console.log(`⏭️  RT除外: ${tweetId}`);
        continue;
      }

      // Discord投稿（2000文字制限対応）
      // 文言なしで本文のみ投稿
      const trimmedText = text.length > 2000 ? text.slice(0, 1997) + '...' : text;
      await message.channel.send(trimmedText);

      // 処理済みに追加
      processedUrls.add(tweetId);
      
      // キャッシュサイズ制限
      if (processedUrls.size > CACHE_LIMIT) {
        const firstItem = processedUrls.values().next().value;
        processedUrls.delete(firstItem);
      }

      console.log(`✅ 投稿完了: ${tweetId}`);
      anySuccess = true;

    } catch (error) {
      console.error(`❌ エラー処理: ${tweetId}`, error.message);
    }

    // レート制限対策（1秒待機）
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  // 元のメッセージを削除（1つでも処理成功した場合）
  if (anySuccess) {
    try {
      await message.delete();
      console.log(`🗑️  元メッセージ削除: ${message.id}`);
    } catch (error) {
      console.error(`⚠️  削除失敗（権限不足の可能性）:`, error.message);
    }
  }
});

// エラーハンドリング
client.on('error', (error) => {
  console.error('Discord エラー:', error);
});

process.on('unhandledRejection', (error) => {
  console.error('未処理エラー:', error);
});

// Bot起動
client.login(process.env.DISCORD_TOKEN);