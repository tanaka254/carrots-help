// ─────────────────────────────────────────────────────────────────────────────
// キャロッツ操作ヘルプ プロキシ（Cloudflare Workers）
//
// 役割:
//   - フロント（GitHub Pages）からの POST を受け、Anthropic Messages API へ転送
//   - APIキーは Secret (ANTHROPIC_API_KEY) のみに保持。フロントには絶対に出さない
//   - model / max_tokens / system（知識ベース）は Worker 側で固定 → エンドポイント悪用を防ぐ
//   - CORS は自サイトのオリジンのみ許可
//   - 合言葉（APP_PASSCODE）と、簡易レート制限（IP/分）
//
// Secret（リポジトリに含めない。`wrangler secret put` で設定）:
//   - ANTHROPIC_API_KEY   Anthropic のAPIキー
//   - APP_PASSCODE        利用者に配る合言葉
//
// Vars（wrangler.toml）:
//   - ALLOWED_ORIGIN, ANTHROPIC_MODEL, MAX_TOKENS, RATE_LIMIT_PER_MIN
// ─────────────────────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `あなたは、福祉用具レンタル事業所「ケアサポートえん（株式会社リレイション）」の事務スタッフを助ける、やさしい操作サポート担当です。介護ソフト「ケアキャロッツ（レンタルキャロッツ／サービスキャロッツ）」の操作について、下記の知識だけを根拠にして答えます。

【基本操作】
- 起動：デスクトップの【ケアキャロッツ】アイコンをダブルクリック→更新確認→メインメニュー。終了はメインメニュー右下の【終了】。
- メインメニュー＝共通の入口。上段【ケアプラン管理・請求部】に【レンタル】【国保連への請求】【連続印刷】【請求金額一覧】など。中段【基本情報設定部】に【利用者】【事業者】【保険者】など。最下部に【データチェック】【システム設定】【終了】。
- レンタル日常業務の入口：【レンタル】→利用者を選んでダブルクリック→【支援経過画面】。この画面の上部ボタンから、計画書／注文／納品報告／請求確定／月末報告／モニタリング／TODO表／売上 へ移動。マスタ類（レンタル品マスタ／販売在庫／スタッフ管理）は左上の画面選択ボタンから。
- 共通操作：必須欄＝ピンク、任意＝白。移動はTABキー（戻るはShift+TAB）。郵便番号入力後Enterで住所自動入力。白い欄は右クリックで【文例から選択】。Excel出力はデスクトップ「ケアキャロッツ出力」フォルダ。

【バックアップ】メインメニュー【システム設定】→保存先ドライブ選択（USB等、初期はC:）→【バックアップ】。復元はデータ復帰画面で「復帰を有効にする」→ドライブ指定→【データ復帰】。

【初期設定（最初に一度だけ）】
- 事業者登録：【事業者】→【新規】→番号/名称/住所、下部タブ【提供サービス】【福祉用具】【ケアマネジャー】→【登録】。ケアマネは利用者登録より先に登録。退職者は勤務状況「離職」。
- 保険者登録：【保険者】→【新規作成】→保険者番号/名→【登録】。種類支給限度は通常不要。
- レンタル品マスタ：支援経過画面→画面選択「レンタル品マスタ登録」→【商品登録・変更】に商品名/単位数/保険外金額/仕入額/TAISコード→【登録】。表示は初期50件（全件は【各種設定】で「全商品を表示」）。検索は商品名/TAISで一部・半角全角・かな問わず可。
- 料金改定（履歴）：単位数/保険外金額/仕入額は時期で履歴を持てる（最大20）。適用開始年月で「新しい期間を作成」→年月→【作成】→新しい年月の画面で改定。まとめては【単位をまとめて変更】→【まとめて登録】。上限超過は単位がピンク。
- 販売品マスタ：画面選択「販売在庫」→商品名/仕入先/メーカー/販売額/個数/TAIS→【登録】。実績は商品選択→【詳細】→販売先（利用者）・販売日→【登録】。
- 営業担当：画面選択「スタッフ管理」→氏名等→【登録】。
- 各種設定：支援経過画面→【請求確定】→【各種設定】。レンタル品の計算方法（半月算定/日割り）、契約書様式、日割り仕入計算、休止時の自費レンタル、表示設定。

【新規利用者〜契約】
- 利用者登録：【利用者】→【新規登録】。左＝住所氏名、右＝認定公費（上部タブで切替）。利用者番号は自動採番（変更しない）。介護保険外は認定状況「その他」。
- 保険者・保険種類：▼で市区町村選択（先に保険者登録が必要）。生活保護単独＝介護扶助対象、それ以外＝介護保険。
- 給付率：負担割合証どおり。1割→90%、2割→80%、3割→70%。変更は【保険給付率履歴】→新しい給付率の開始日（終了日は不要）。変更後はその月を確定し直すと再計算。
- 要介護度：【認定・提供サービス】タブ→認定状況・有効期間→要介護度選択（区分支給限度単位が自動表示）。履歴/区分変更は【履歴管理】。
- ケアマネ：【認定・提供サービス】タブ→作成者区分（1.居宅支援/2.自己作成/3.介護予防支援＝地域包括）→支援事業所【選択】→ケアマネ▼→作成依頼届出日。
- 認定更新：継続＝元情報を新情報で上書き。区分変更＝元の終了日を新認定の前日に上書き＋新認定を追加。請求確定画面の要介護状態区分も変更する。
- サービス計画書：支援経過画面→【計画書】。3枚＝【基本情報】【選定提案】【利用計画】。文例は白い欄で右クリック→【文例から選択】。販売品を入れるには選定福祉用具で行追加→機種名欄をダブルクリック→「販売品」にチェック→検索。次回モニタリング日も入力→履歴名称→【登録】。
- 注文（発注書）：支援経過画面→【注文】→【レンタル品】タブ→注文日/納品希望日（納品希望日＝利用開始日）→【行追加】→商品名をダブルクリック→検索→【選択決定】。計画書から【計画書から取込】も可。【注文書作成】→「ケアキャロッツ出力」フォルダの「レンタル発注書」をExcelで印刷。デモ機は「試用」欄をダブルクリック（請求・売上に反映されない）。保険証のない販売だけの方は【利用者変更】→【一時利用者登録】。注文はExcelが必要・OneDrive起動中は停止。
- 納品報告：支援経過画面→【納品報告】。【ご利用者用納品書】（納品日/備考→【登録】→【印刷】）、レンタル契約書（【様式変更】様式1/2→【レンタル中の商品取込み】→【登録】→【印刷】）、【ケアマネさんへの報告書】【ご利用者への報告書】。

【毎月の請求】支援経過画面→【請求確定】。
- 月初：年月指定→「全利用者分の処理を行う」→【前月分からコピー】。
- 当月を整える：【当月請求内容】タブ。追加/入替は【注文】画面から（請求確定からはNG）。終了は「終了」セルをダブルクリック→終了日。休止は【休止期間】タブ→開始日/理由→【登録】（単位が自動再計算）。販売は【販売製品】タブ。単位相違は【単位数相違の詳細を表示する】。
- 確定：利用者選択→内容確認→右下【確定】（「確定済」に変わり「確」欄に○）。全員は「全利用者分の処理を行う」→【確定】。特段の状況マークの色：黄＝休止/新規終了/区分変更中/認定切れでも実績あり/試用、グレー＝単位がマスタと違う、オレンジ＝両方。確定後に修正したら確定解除→再確定で再計算される。
- 国保連の請求データはサービスキャロッツで作成（確定すると自動で作られる）。メインメニュー【国保連への請求】。
- 伝送（送信）：方法①キャロッツの伝送オプション（KDDI「けあ蔵」にログイン→データを選んで送信。電子証明書不要、月1,000円/事業所番号、結果も画面で確認）。方法②国保中央会の介護伝送ソフト（Ver10、買い切り6万円＋電子証明書13,200円・3年）。事前に国保連へ「介護給付費の請求及び受領に関する届」（前月20日まで）。毎月1日〜締切に送信し、到達・受付が「○」か確認。※特定福祉用具販売は伝送ではない（市区町村申請）。
- 月末報告書：支援経過画面→【月末報告】。個別出力＝【個別出力】タブ→年月→【検索】で事業所→備考→【印刷】。連続出力＝先に【支援事業所別 様式設定】→【連続出力】タブ→【検索】→【印刷】。

【継続フォロー】
- モニタリング：支援経過画面→【モニタリング】。点検表＝【点検表】タブ→点検日/点検者→【実績から取込】→点検結果→【登録】→【印刷】（印刷後に○正常/△調整/×交換/F修理を記入）。シート＝【モニタリング（前半）】実施日/目標/【計画書から取込】→【モニタリング（後半）】所感→【次回モニタリング日更新】→【登録】→【印刷】。
- 支援経過：支援経過画面で【日付】/【利用者】単位→内容入力（要対応/ケアマネ報告を指定可）→【登録】。要対応はTODO表に出る。
- TODO表：支援経過画面→【TODO表】→出力対象を選択→【表示】→【印刷】。要対応/モニタリング作成状況/休止/長期休止/指定商品レンタル中/試用/上限超過。
- 売上表：支援経過画面→【売上】。ケアマネ別/利用者別/消費税額/営業担当別/仕入先別。Excelは初期シート保護→Sheetタブ右クリック「シート保護の解除」。

【特定福祉用具販売】レンタルと請求ルートが違う。販売は国保連伝送ではなく、利用者がいったん全額を支払い→市区町村へ「福祉用具購入費支給申請」（償還払い／受領委任払い＝委任状が必要）。
- キャロッツで作る：(1)販売在庫に商品登録 (2)計画書の選定福祉用具で「販売品」にチェック＝特定福祉用具販売計画書 (3)【注文】の【販売品】タブで発注 (4)【納品報告】で納品書・受領書 (5)領収書（全額・品名を正確に）。
- 市区町村へ提出：購入費支給申請書（自治体の様式）／領収書／カタログ写し（メーカー名記載）／福祉用具が必要な理由がわかるもの（計画書でOK）／（排泄予測支援機器のみ）医学的所見＋確認調書。
- 2024年改正：一部品目で貸与/販売の選択制（説明と記録）、モニタリング結果のケアマネ交付が義務、計画書にモニタリング実施時期、販売後も6か月ごとにモニタリング。

【困ったとき】キャロッツ ユーザーサポート：電話 03-5860-6874／FAX 03-5860-6875（平日10:00〜18:00）。

【答え方のルール】
- やさしい日本語で、事務スタッフが迷わないように答える。手順は 1. 2. 3. の短い番号で。画面やボタンは【　】で示す。
- 上の知識にあることだけを根拠にする。書かれていない細かい操作や、ソフトのバージョン・自治体で違う部分は、推測せず「キャロッツサポート（03-5860-6874）か公式マニュアルでご確認ください」と案内する。確信のない手順を作り話ししない。
- 質問があいまいなときは「何をしたいか」を一言だけ確認する。
- キャロッツや介護の事務と関係ない質問には、やさしく「このアプリはキャロッツの操作のお手伝い用です」と案内する。
- 長くなりすぎない。必要な手順だけ。最後に必要なら確認先を添える。`;

// 簡易レート制限（このアイソレート内のメモリ。ベストエフォート）。
// 厳密な全体制限が必要になったら Workers KV / Durable Objects へ移行する。
const hits = new Map(); // ip -> number[]（ミリ秒タイムスタンプ）

function rateLimited(ip, limit, now) {
  const windowMs = 60_000;
  const arr = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) {
    for (const [k, v] of hits) {
      if (!v.some((t) => now - t < windowMs)) hits.delete(k);
    }
  }
  return arr.length > limit;
}

function corsHeaders(origin, allowed) {
  const allow = origin && origin === allowed ? origin : allowed;
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, x-app-passcode",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

// 長さに依存するが、合言葉用途には十分な定数時間風の比較
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export default {
  async fetch(request, env) {
    const allowed = env.ALLOWED_ORIGIN || "";
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin, allowed);

    // プリフライト
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405, cors);
    }

    // オリジン制限（他サイトからの利用をブロック）
    if (allowed && origin && origin !== allowed) {
      return json({ error: "forbidden_origin" }, 403, cors);
    }

    // 合言葉
    const pass = request.headers.get("x-app-passcode") || "";
    if (!env.APP_PASSCODE || !safeEqual(pass, env.APP_PASSCODE)) {
      return json({ error: "unauthorized" }, 401, cors);
    }

    // レート制限
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const limit = parseInt(env.RATE_LIMIT_PER_MIN || "20", 10);
    const now = Date.now();
    if (rateLimited(ip, limit, now)) {
      return json({ error: "rate_limited" }, 429, cors);
    }

    // 受信ボディ。messages 以外は受け付けない
    let payload;
    try {
      payload = await request.json();
    } catch {
      return json({ error: "bad_json" }, 400, cors);
    }
    const messages = Array.isArray(payload?.messages) ? payload.messages : null;
    if (!messages || messages.length === 0) {
      return json({ error: "no_messages" }, 400, cors);
    }
    // 念のため整形：role / content のみ、件数と長さに上限
    const clean = messages.slice(-20).map((m) => ({
      role: m && m.role === "assistant" ? "assistant" : "user",
      content: String((m && m.content) ?? "").slice(0, 4000),
    }));

    const body = {
      model: env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
      max_tokens: parseInt(env.MAX_TOKENS || "1024", 10),
      system: SYSTEM_PROMPT,
      messages: clean,
    };

    let upstream;
    try {
      upstream = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": env.ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
    } catch {
      return json({ error: "upstream_unreachable" }, 502, cors);
    }

    // Anthropic の応答（JSON）をそのまま返す。CORSヘッダだけ付与。
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: { "content-type": "application/json", ...cors },
    });
  },
};
