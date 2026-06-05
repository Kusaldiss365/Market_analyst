const SAMPATH_URL =
  "https://www.sampath.lk/rates-and-charges?activeTab=exchange-rates";

const USD_LKR_URL = "https://open.er-api.com/v6/latest/USD";

const BTC_USD_URL = "https://api.coinbase.com/v2/prices/BTC-USD/spot";

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendDailyMarketUpdate(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.searchParams.get("run") === "now") {
      await sendDailyMarketUpdate(env);
      return new Response("Manual market update sent!");
    }

    return new Response("Market Watcher is running. Use ?run=now to test.");
  }
};

async function sendDailyMarketUpdate(env) {
  try {
    const [sgdLkr, usdLkr, btcUsd] = await Promise.all([
      getSampathSgdRate(),
      getUsdLkrRate(),
      getBtcUsdRate()
    ]);

    const message = formatDailyMessage({
      sgdLkr,
      usdLkr,
      btcUsd
    });

    await sendTelegramMessage(env, message);
  } catch (error) {
    await sendTelegramMessage(
      env,
      `⚠️ Market Watcher Error\n\n${error.message}\n\nChecked at: ${getSriLankaTime()}`
    );
  }
}

async function getSampathSgdRate() {
  const response = await fetch(SAMPATH_URL, {
    headers: {
      "User-Agent": "Mozilla/5.0 MarketWatcher/1.0",
      "Accept": "text/html"
    }
  });

  if (!response.ok) {
    throw new Error(`Sampath page failed: HTTP ${response.status}`);
  }

  const html = await response.text();

  const cleanText = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

  const regex =
    /SGD\s*,?\s*Singapore Dollar\s*,?\s*([0-9]+(?:\.[0-9]+)?)/i;

  const match = cleanText.match(regex);

  if (!match) {
    throw new Error("Could not find SGD/LKR rate from Sampath page");
  }

  return {
    pair: "SGD/LKR",
    rate: Number(match[1]),
    source: "Sampath Bank"
  };
}

async function getUsdLkrRate() {
  const response = await fetch(USD_LKR_URL, {
    headers: {
      "Accept": "application/json",
      "User-Agent": "MarketWatcher/1.0"
    }
  });

  if (!response.ok) {
    throw new Error(`USD/LKR API failed: HTTP ${response.status}`);
  }

  const data = await response.json();

  if (!data.rates || !data.rates.LKR) {
    throw new Error("Could not extract USD/LKR rate");
  }

  return {
    pair: "USD/LKR",
    rate: Number(data.rates.LKR),
    source: "ExchangeRate API"
  };
}

async function getBtcUsdRate() {
  const response = await fetch(BTC_USD_URL, {
    headers: {
      "Accept": "application/json",
      "User-Agent": "MarketWatcher/1.0"
    }
  });

  if (!response.ok) {
    throw new Error(`Coinbase BTC failed: HTTP ${response.status}`);
  }

  const data = await response.json();

  return {
    pair: "BTC/USD",
    price: Number(data.data.amount),
    source: "Coinbase"
  };
}

function formatDailyMessage({ sgdLkr, usdLkr, btcUsd }) {
  return `
📊 Daily Market Update

🇸🇬 SGD/LKR
Rate: Rs. ${sgdLkr.rate.toFixed(4)}
Source: ${sgdLkr.source}

💵 USD/LKR
Rate: Rs. ${usdLkr.rate.toFixed(4)}
Source: ${usdLkr.source}

₿ BTC/USD
Price: $${btcUsd.price.toLocaleString()}
Source: ${btcUsd.source}

Checked at: ${getSriLankaTime()}
`.trim();
}

function getSriLankaTime() {
  return new Date().toLocaleString("en-LK", {
    timeZone: "Asia/Colombo",
    dateStyle: "medium",
    timeStyle: "short"
  });
}

async function sendTelegramMessage(env, message) {
  const telegramUrl =
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;

  const response = await fetch(telegramUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      chat_id: env.TELEGRAM_CHAT_ID,
      text: message
    })
  });

  if (!response.ok) {
    throw new Error(`Telegram failed: HTTP ${response.status}`);
  }
}