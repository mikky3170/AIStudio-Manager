// [稼働Ver 作業版 Rev.5] コードの安全テキスト圧縮強化＆中盤対話完全保持＆人間とAIの対話ドラマ特化プロンプトへの根本治療
// AI Studio 開発ナレッジ自動要約＆同期エンジン
// （手繰り寄せ型巻き戻し ＆ 全会話走査 ＆ 30万tk肥大化警告 ＆ 動的アカウント判定 ＆ 拡張更新時自己停止ガード ＆ 30秒/60秒フォールバック搭載）

let scanTimerId = null;
let injectTimerId = null;
let lastKnownAccountId = null;

// 拡張機能のコンテキストが有効かチェックし、無効化されていたらタイマーを自己破棄する
function isContextValid() {
  if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.id) {
    if (scanTimerId) clearInterval(scanTimerId);
    if (injectTimerId) clearInterval(injectTimerId);
    return false;
  }
  return true;
}

// URLを正規化（クエリパラメータやハッシュを除去し、同一チャットの別URL誤認を防止）
function getNormalizedUrl() {
  return window.location.href.split("?")[0].split("#")[0].replace(/\/+$/, "");
}

// 🛡️ アカウント番号の動的・多重リアルタイム判定（ID 1決め打ち固定の完全根絶）
async function resolveCurrentAccountId() {
  // ① URLパスの /u/(\d+) を最優先でリアルタイム解析 (/u/0 ➜ ID 1, /u/1 ➜ ID 2, /u/2 ➜ ID 3, /u/3 ➜ ID 4)
  const pathMatch = window.location.pathname.match(/\/u\/(\d+)/);
  if (pathMatch) {
    lastKnownAccountId = parseInt(pathMatch[1], 10) + 1;
    return lastKnownAccountId;
  }

  // ② URLクエリパラメータの authuser=X 判定
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const authUser = urlParams.get("authuser");
    if (authUser !== null && /^\d+$/.test(authUser)) {
      lastKnownAccountId = parseInt(authUser, 10) + 1;
      return lastKnownAccountId;
    }
  } catch (e) {}

  // ③ URLにアカウント識別子がない場合、バックグラウンド側（タブID対照表）へ逆引き照会
  if (isContextValid()) {
    try {
      const response = await new Promise(resolve => {
        chrome.runtime.sendMessage({ type: "RESOLVE_ACCOUNT_ID" }, res => {
          resolve(res && res.accountId ? res.accountId : null);
        });
      });
      if (response && response >= 1 && response <= 4) {
        lastKnownAccountId = response;
        return lastKnownAccountId;
      }
    } catch (e) {}
  }

  // ④ 直前までに確定したアカウント番号があればそれを維持（安易にID 1へ上書きしない）
  if (lastKnownAccountId && lastKnownAccountId >= 1 && lastKnownAccountId <= 4) {
    return lastKnownAccountId;
  }

  // ⑤ 完全に手掛かりがない初期状態のみID 1とする
  return 1;
}

function extractChatTitle() {
  const titleEl = document.querySelector('input[aria-label="Prompt name"], h1, .prompt-title');
  if (titleEl) {
    return titleEl.value || titleEl.innerText || "名称未設定のタスク";
  }
  return document.title.replace(" - Google AI Studio", "").trim() || "作業中タスク";
}

// === トークン数抽出（通常表記 ＆ k/M短縮表記に完全対応） ===
function extractTokens() {
  const uiSelectors = [
    'ms-token-count',
    '[data-test-id="token-count"]',
    '.token-count',
    '.token-counter',
    'ms-run-settings',
    'mat-sidenav',
    'footer',
    'mat-toolbar'
  ];

  for (const selector of uiSelectors) {
    const els = document.querySelectorAll(selector);
    for (const el of els) {
      if (el.closest('ms-chat-turn, ms-user-turn, ms-model-turn, .chat-turn-container')) continue;
      const text = el.innerText || el.textContent || "";
      const val = parseTokenStringFromUI(text);
      if (val > 0) return val;
    }
  }
  return 0;
}

function parseTokenStringFromUI(text) {
  if (!text) return 0;

  // 1. スラッシュ形式 (例: "320,123 / 1,048,576" や "320k / 1M")
  const slashMatch = text.match(/([\d,.]+\s*[kmb]?)\s*\/\s*[\d,.]+/i);
  if (slashMatch) {
    return convertUnitStringToNumber(slashMatch[1]);
  }

  // 2. tokens形式 (例: "320,123 tokens" や "320.5k tokens")
  const tokenMatch = text.match(/([\d,.]+\s*[kmb]?)\s*tokens?/i);
  if (tokenMatch) {
    return convertUnitStringToNumber(tokenMatch[1]);
  }

  return 0;
}

function convertUnitStringToNumber(str) {
  if (!str) return 0;
  const clean = str.replace(/,/g, '').trim().toLowerCase();
  
  if (clean.endsWith('m')) {
    const num = parseFloat(clean.replace('m', ''));
    return isNaN(num) ? 0 : Math.round(num * 1000000);
  }
  if (clean.endsWith('k')) {
    const num = parseFloat(clean.replace('k', ''));
    return isNaN(num) ? 0 : Math.round(num * 1000);
  }
  if (clean.endsWith('b')) {
    const num = parseFloat(clean.replace('b', ''));
    return isNaN(num) ? 0 : Math.round(num * 1000000000);
  }

  const num = parseInt(clean, 10);
  return isNaN(num) ? 0 : num;
}

// ステータス定期同期 ＆ 30万tk肥大化警告ボタンの動的更新
async function scanAndSend() {
  if (!isContextValid()) return;

  const accountId = await resolveCurrentAccountId();
  const title = extractChatTitle();
  const tokens = extractTokens();
  const normalizedUrl = getNormalizedUrl();

  updateButtonWarningState(tokens);

  try {
    chrome.runtime.sendMessage({
      type: "UPDATE_STATUS",
      data: {
        accountId: accountId,
        title: title,
        tokens: tokens,
        url: normalizedUrl,
        rawUrl: window.location.href
      }
    }).catch(() => {});
  } catch (e) {
    if (!isContextValid()) return;
  }
}

// 30万トークンを超えたら要約ボタンをオレンジ色の警告状態にする
function updateButtonWarningState(tokens) {
  const btn = document.getElementById("studio-manager-knowledge-btn");
  if (!btn || btn.disabled) return;

  if (tokens >= 300000) {
    const kTokens = Math.round(tokens / 1000);
    btn.innerText = `⚠️ ${kTokens}k tk (F5更新 ➜ 要約＆新チャット推奨)`;
    btn.style.background = "#d97706";
    btn.style.borderColor = "#f59e0b";
  } else {
    btn.innerText = "🧠 ナレッジ要約してマネージャーへ同期";
    btn.style.background = "#0284c7";
    btn.style.borderColor = "#38bdf8";
  }
}

scanAndSend();
scanTimerId = setInterval(scanAndSend, 3000);

// === 【手繰り寄せ型巻き戻し ＆ 全履歴走査エンジン】 ===

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// 🛡️ テキストレベルでの安全コード圧縮エンジン（DOM要素をいじらず、生コードの巨塊だけをスマートにシュリンク）
function compressCodeBlocks(text) {
  if (!text) return "";

  // 1. マークダウンのコードブロック（```）の圧縮
  let result = text.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (match, lang, code) => {
    const lines = code.trim().split("\n");
    if (lines.length <= 6) return match;
    const firstLine = lines[0].substring(0, 70);
    const lastLine = lines[lines.length - 1].substring(0, 70);
    return `\`\`\`${lang}\n${firstLine}\n// ... [コードブロック省略: 計 ${lines.length} 行] ...\n${lastLine}\n\`\`\``;
  });

  // 2. マークダウンなしで生のまま回収された「連続する長大コード行」のテキスト圧縮
  // （インデントされた行や中括弧、記号が12行以上続くブロックを自動検出して圧縮し、会話テキストを保護）
  const lines = result.split("\n");
  const condensed = [];
  let inCodeChunk = false;
  let codeChunkLines = [];

  function isCodeLikeLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return true; // 空行はコードの一部とみなす
    // JavaScript/HTML/CSS特有の記号パターン
    if (/^(import|export|const|let|var|function|class|if|else|for|while|switch|case|return|async|await|try|catch|finally)\b/.test(trimmed)) return true;
    if (/[{};><=\[\]\(\)]/.test(trimmed) && !/[。、！？]$/.test(trimmed)) return true;
    if (/^\s{2,}/.test(line)) return true; // 2スペース以上のインデント
    if (/^(<[a-zA-Z0-9_-]+|<\/[a-zA-Z0-9_-]+|\/\*|\*|\/\/)/.test(trimmed)) return true;
    return false;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isCodeLikeLine(line)) {
      codeChunkLines.push(line);
      if (codeChunkLines.length >= 12) {
        inCodeChunk = true;
      }
    } else {
      if (inCodeChunk && codeChunkLines.length >= 12) {
        condensed.push(codeChunkLines[0].substring(0, 70));
        condensed.push(`// ... [長大コードテキスト省略: 計 ${codeChunkLines.length} 行] ...`);
        condensed.push(codeChunkLines[codeChunkLines.length - 1].substring(0, 70));
      } else {
        condensed.push(...codeChunkLines);
      }
      inCodeChunk = false;
      codeChunkLines = [];
      condensed.push(line);
    }
  }

  if (inCodeChunk && codeChunkLines.length >= 12) {
    condensed.push(codeChunkLines[0].substring(0, 70));
    condensed.push(`// ... [長大コードテキスト省略: 計 ${codeChunkLines.length} 行] ...`);
    condensed.push(codeChunkLines[codeChunkLines.length - 1].substring(0, 70));
  } else {
    condensed.push(...codeChunkLines);
  }

  return condensed.join("\n");
}

// 🛡️ 中盤の深い議論（人間のPM判断・方針転換）を絶対にゴミ箱に捨てない3層サンプラー
function smartSampleContext(fullText, maxChars = 38000) {
  if (fullText.length <= maxChars) return fullText;

  // 会話全体を均等に俯瞰できるよう、先頭30%（目的）、中盤35%（議論・方針転換）、終盤35%（決定）でサンプリング
  const headChars = Math.floor(maxChars * 0.30);
  const midChars = Math.floor(maxChars * 0.35);
  const tailChars = Math.floor(maxChars * 0.35);

  const midStart = Math.floor((fullText.length - midChars) / 2);

  return `${fullText.substring(0, headChars)}\n\n...（中略: コード省略・中盤へ移行）...\n\n${fullText.substring(midStart, midStart + midChars)}\n\n...（中略: コード省略・終盤へ移行）...\n\n${fullText.substring(fullText.length - tailChars)}`;
}

async function rewindToTopByHand(updateProgress) {
  updateProgress("頑固なスクロールを手繰り寄せて最上部へ移動中...");

  let prevTopElement = null;
  let noChangeCount = 0;

  for (let i = 0; i < 25; i++) {
    const turns = document.querySelectorAll('ms-chat-turn, ms-prompt-chunk, ms-response-chunk, .chat-turn');
    if (turns.length > 0) {
      const topTurn = turns[0];
      topTurn.scrollIntoView({ behavior: 'instant', block: 'start' });

      if (topTurn === prevTopElement) {
        noChangeCount++;
        if (noChangeCount >= 3) break;
      } else {
        noChangeCount = 0;
      }
      prevTopElement = topTurn;
    }
    await sleep(150);
  }
}

async function extractFullChatHistoryWithHand(updateProgress) {
  const allTexts = [];
  const seenTexts = new Set();

  await rewindToTopByHand(updateProgress);

  updateProgress("てっぺんから下へ全会話を回収中...");
  await sleep(250);

  let prevBottomElement = null;
  let noChangeCount = 0;

  for (let step = 0; step < 40; step++) {
    const turns = document.querySelectorAll('ms-chat-turn, ms-prompt-chunk, ms-response-chunk, .chat-turn');

    turns.forEach(el => {
      if (el.closest('.input-area, ms-chat-input, footer, mat-toolbar')) return;
      if (el.tagName !== 'MS-CHAT-TURN' && el.closest('ms-chat-turn')) return;

      const clone = el.cloneNode(true);
      clone.querySelectorAll('button, svg, mat-icon, mat-menu, ms-thought-chunk, .thought-panel, ms-chat-turn-options').forEach(n => n.remove());

      const textarea = el.querySelector('textarea, input');
      let txt = (textarea && textarea.value) ? textarea.value.trim() : (clone.innerText ? clone.innerText.trim() : "");

      if (txt.length > 2 && !/^Model\s+\d+:\d+$/i.test(txt)) {
        const key = `${txt.substring(0, 60)}_${txt.length}`;
        if (!seenTexts.has(key)) {
          seenTexts.add(key);
          allTexts.push(compressCodeBlocks(txt));
        }
      }
    });

    if (turns.length > 0) {
      const bottomTurn = turns[turns.length - 1];
      bottomTurn.scrollIntoView({ behavior: 'instant', block: 'end' });

      if (bottomTurn === prevBottomElement) {
        noChangeCount++;
        if (noChangeCount >= 2) break;
      } else {
        noChangeCount = 0;
      }
      prevBottomElement = bottomTurn;
    }

    await sleep(150);
  }

  const fullTextCombined = allTexts.join("\n\n---\n\n");
  return smartSampleContext(fullTextCombined);
}

// 🚀 Gemini API 堅牢通信基盤 (第1優先 30秒 ➜ 第2優先 60秒フォールバック ＆ AbortControllerタイマー破棄)
async function requestGeminiApiWithFallback(apiKey, promptText) {
  const primaryModel = "gemini-3.5-flash-lite";
  const fallbackModel = "gemini-flash-lite-latest";

  const body = {
    contents: [{ parts: [{ text: promptText }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2500
    }
  };

  async function executeSingleFetch(modelName, timeoutMs) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const errMsg = errJson.error?.message || `HTTP ${res.status}`;
        throw new Error(errMsg);
      }

      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
      return { text, usedModel: modelName };
    } catch (err) {
      if (err.name === "AbortError") {
        throw new Error(`通信タイムアウト (${timeoutMs / 1000}秒超過)`);
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  // 1. 第1優先モデルの試行 (30秒タイムアウト)
  let primaryError = null;
  try {
    return await executeSingleFetch(primaryModel, 30000);
  } catch (err1) {
    primaryError = err1;
    console.warn(`[ナレッジ要約] 第1優先 (${primaryModel} / 30秒) で失敗: ${err1.message}。第2優先 (${fallbackModel} / 60秒) へ自動フォールバックします...`);
  }

  // 2. 第2優先モデルの試行 (60秒タイムアウト)
  try {
    return await executeSingleFetch(fallbackModel, 60000);
  } catch (err2) {
    console.error(`[ナレッジ要約] 第2優先 (${fallbackModel} / 60秒) も失敗: ${err2.message}`);
    const detailMsg = `⚠️ 【AI要約エラー】\n` +
      `・第1優先 (${primaryModel} / 30秒): ${primaryError ? primaryError.message : '不明なエラー'}\n` +
      `・第2優先 (${fallbackModel} / 60秒): ${err2.message}\n\n` +
      `※ネットワーク接続またはAI Studio発行のAPIキー設定をご確認ください。`;
    throw new Error(detailMsg);
  }
}

// 🧠 人間とAIの対話ドラマ・意思決定プロセス特化型 要約プロンプト
async function callGeminiForKnowledgeSummary(chatContext, apiConfig) {
  const prompt = `あなたはプロのシニアソフトウェアエンジニア兼プロジェクトマネージャーです。
以下に提供する【開発者とAIのアジャイル対話ログ】を最初から最後まで時系列でしっかりと読み解き、後から新チャットへ引き継ぐ際や振り返る際に最も価値の高い【開発ナレッジ・意思決定教訓カード】を作成してください。

【最重要：読み解き方の絶対ルール（コードの完全読み飛ばし）】
1. ログの中には長大なプログラムコードが含まれていますが、コードの中身は一切無視し、1文字も読まずに読み飛ばしてください。
2. あなたが着目すべきは、コードの前後で行われている「ユーザーの発言」と「アシスタントの返答・提案・方針」という【日本語の対話部分のみ】です。
3. プログラム言語の文法や技術解説（正規表現の書き方、CSSの当て方、関数名やイベント仕様など）の解説をする行為は固く禁じます。
4. 書くべきは、「ユーザーが何に疑問を抱き、AIがどこで的外れ・見落としの提案をし、人間がどう手綱を握って方針転換したか」という【対話のドラマとマネジメント判断】のみです。

【厳格な出力フォーマット】
以下の4つの見出し（■）を使って、日本語のプレーンテキストで箇条書きで出力してください。Markdownの太字記号（**）や装飾記号は最小限にしてください。

■ セッションの目的
（このチャット全体で何を検討・開発・改善しようとしたかを1〜2行で簡潔に）

■ 🛠️ 主な決定事項・コード改修（または現在発生中の障害）
・（セッション全体で最終的に決定した方針や、実装・修正した重要ポイントを時系列順に2〜4行）
・（途中で新チャットへ引き継ぐ場合：現在どこまで進み、何が未解決で詰まっているかを2〜4行）

■ ⚠️ 生成AIの癖・ハマった罠・落とし穴
・（AIが仕様や前提を見落として頓珍漢な提案をした箇所、人間が近視眼的な機能増設の罠に気づいてブレーキをかけた点、ハルシネーションや指示の誤解など、AIとの対話で苦労したリアルな罠を2〜4行）

■ 💡 確立した教訓・成功アプローチ（次回への引き継ぎ）
・（例外をシステムで無理に作らず運用で割り切る判断、AIへの手綱の握り方、新チャットに引き継ぐ際の必須注意点を2〜4行）

【セッション全体の全対話ログ】
${chatContext}
`;

  return await requestGeminiApiWithFallback(apiConfig.geminiApiKey, prompt);
}

function validateSummaryCompleteness(text) {
  if (!text || text.length < 120) return false;

  const hasPurpose = text.includes("■ セッションの目的");
  const hasDecision = text.includes("■ 主な決定事項") || text.includes("■ 🛠️ 主な決定事項");
  const hasTrapsOrKnowhow = (
    text.includes("■ ⚠️ 生成AIの癖") ||
    text.includes("■ 生成AIの癖") ||
    text.includes("■ 得られたノウハウ") ||
    text.includes("■ 💡 確立した教訓") ||
    text.includes("■ 確立した教訓")
  );

  if (!hasPurpose || !hasDecision || !hasTrapsOrKnowhow) return false;

  const trimmed = text.trim();
  if (trimmed.endsWith("、") || trimmed.endsWith(",")) return false;

  const decisionPart = text.split(/■\s*(?:🛠️\s*)?主な決定事項[^\n]*([\s\S]*?)(?=■|$)/i)[1] || "";
  if (decisionPart.trim().length < 15) return false;

  return true;
}

async function executeKnowledgeSync(btn) {
  if (!isContextValid()) {
    alert("拡張機能が更新されました。最新の状態で利用するため、AI Studioのページを一度再読み込み（F5）してください。");
    return;
  }

  btn.disabled = true;

  const accountId = await resolveCurrentAccountId();
  const title = extractChatTitle();
  const normalizedUrl = getNormalizedUrl();

  const fullText = await extractFullChatHistoryWithHand((msg) => {
    btn.innerText = `⏳ ${msg}`;
  });

  if (!fullText || fullText.length < 10) {
    alert("会話内容が取得できませんでした。AI Studioにメッセージが表示されているかご確認ください。");
    btn.disabled = false;
    btn.innerText = "🧠 ナレッジ要約してマネージャーへ同期";
    return;
  }

  chrome.storage.local.get(["apiConfig"], async (res) => {
    if (!isContextValid()) return;

    const apiConfig = res.apiConfig || {};

    let summaryText = "";
    let usedModel = "gemini-3.5-flash-lite";

    if (apiConfig.geminiApiKey) {
      btn.innerText = `🤖 AI要約中... (30秒/60秒フォールバック搭載)`;
      try {
        const aiResponse = await callGeminiForKnowledgeSummary(fullText, apiConfig);
        summaryText = aiResponse.text;
        usedModel = aiResponse.usedModel;

        const isValid = validateSummaryCompleteness(summaryText);
        if (!isValid) {
          console.warn("不完全な要約を検知:", summaryText);
          alert("⚠️ 【要約の途切れを検知しました】\n\n会話が長大化し、ブラウザのメモリ圧迫により要約が途中で途切れてしまった可能性があります。\n\nお手数ですが、一度キーボードの【F5】キーを押してページを再読み込みしてから、もう一度「要約ボタン」を押してください。");
          
          btn.disabled = false;
          btn.innerText = "⚠️ F5更新後に再試行してください";
          btn.style.background = "#d97706";
          return;
        }

      } catch (err) {
        console.error("Gemini API Error:", err);
        summaryText = `【自動要約エラー】\n${err.message}\n\n■ 会話スニペット:\n${fullText.substring(0, 400)}...`;
      }
    } else {
      summaryText = `■ セッションの目的\n${title} の作業セッション\n\n■ 会話スニペット (APIキーを設定すると詳細要約されます)\n${fullText.substring(0, 400)}...\n\n■ 💡 重要キーワード\n・${title}、作業ログ`;
      usedModel = "未連携(スニペット)";
    }

    const now = new Date();
    const dateStr = `${now.getMonth() + 1}/${now.getDate()}`;
    const timeStr = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
    const formattedDate = `${dateStr} ${timeStr}`;

    try {
      chrome.runtime.sendMessage({
        type: "SAVE_KNOWLEDGE_SUMMARY",
        data: {
          accountId: accountId,
          title: title,
          url: normalizedUrl,
          summary: summaryText,
          chatDate: formattedDate,
          updatedAt: formattedDate,
          usedModel: usedModel
        }
      }, () => {
        btn.innerText = "✅ ナレッジ同期完了！";
        setTimeout(() => {
          btn.disabled = false;
          scanAndSend();
        }, 2500);
      });
    } catch (e) {
      console.warn("ナレッジ送信時コンテキスト切断:", e);
    }
  });
}

function injectKnowledgeButton() {
  if (!isContextValid()) return;
  if (document.getElementById("studio-manager-knowledge-btn")) return;

  const btn = document.createElement("button");
  btn.id = "studio-manager-knowledge-btn";
  btn.innerText = "🧠 ナレッジ要約してマネージャーへ同期";
  btn.style.cssText = `
    position: fixed;
    top: 14px;
    right: 90px;
    z-index: 999999;
    background: #0284c7;
    color: white;
    border: 1px solid #38bdf8;
    padding: 8px 15px;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(0,0,0,0.5);
    transition: all 0.2s;
  `;

  btn.onmouseover = () => {
    if (btn.style.background !== "rgb(217, 119, 6)") btn.style.background = "#0369a1";
  };
  btn.onmouseout = () => {
    if (btn.style.background !== "rgb(217, 119, 6)") btn.style.background = "#0284c7";
  };
  btn.onclick = () => executeKnowledgeSync(btn);

  document.body.appendChild(btn);
}

setTimeout(injectKnowledgeButton, 1500);
injectTimerId = setInterval(injectKnowledgeButton, 3000);