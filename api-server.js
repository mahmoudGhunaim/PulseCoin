import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = process.env.PORT || 3001;
const COINLORE_BASE = "https://api.coinlore.net/api";
const DIST_DIR = path.join(__dirname, "dist");

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType =
    {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".ico": "image/x-icon",
    }[ext] || "application/octet-stream";

  fs.readFile(filePath, (error, data) => {
    if (error) {
      sendJson(res, 404, { error: "File not found" });
      return;
    }

    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
}

async function fetchCoinLore(endpoint, params = {}) {
  const target = new URL(`${COINLORE_BASE}${endpoint}`);

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      target.searchParams.set(key, String(value));
    }
  });

  const response = await fetch(target, {
    headers: { accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`CoinLore returned ${response.status}`);
  }

  return response.json();
}

function getNumericQuery(value, fallback) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

async function handleApi(res, reqUrl) {
  try {
    if (reqUrl.pathname === "/api/health") {
      sendJson(res, 200, { ok: true, provider: "CoinLore", live: true });
      return;
    }

    if (reqUrl.pathname === "/api/global") {
      sendJson(res, 200, await fetchCoinLore("/global/"));
      return;
    }

    if (reqUrl.pathname === "/api/tickers") {
      const start = getNumericQuery(reqUrl.searchParams.get("start"), 0);
      const limit = getNumericQuery(reqUrl.searchParams.get("limit"), 100);
      sendJson(res, 200, await fetchCoinLore("/tickers/", { start, limit }));
      return;
    }

    if (reqUrl.pathname.startsWith("/api/ticker/")) {
      const id = reqUrl.pathname.split("/").pop();
      if (!id) {
        sendJson(res, 400, { error: "Missing coin id" });
        return;
      }

      sendJson(res, 200, await fetchCoinLore("/ticker/", { id }));
      return;
    }

    if (reqUrl.pathname.startsWith("/api/coin-markets/")) {
      const id = reqUrl.pathname.split("/").pop();
      if (!id) {
        sendJson(res, 400, { error: "Missing coin id" });
        return;
      }

      sendJson(res, 200, await fetchCoinLore("/coin/markets/", { id }));
      return;
    }

    sendJson(res, 404, { error: "API route not found" });
  } catch (error) {
    sendJson(res, 502, {
      error: "Unable to reach CoinLore",
      details: error.message,
    });
  }
}

function resolveDistPath(urlPath) {
  const normalized = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, "");
  const requested = normalized === "/" ? "/index.html" : normalized;
  const candidate = path.join(DIST_DIR, requested);

  if (candidate.startsWith(DIST_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }

  return path.join(DIST_DIR, "index.html");
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host}`);

  if (reqUrl.pathname.startsWith("/api/")) {
    handleApi(res, reqUrl);
    return;
  }

  if (req.method !== "GET") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }

  if (!fs.existsSync(DIST_DIR)) {
    sendJson(res, 503, {
      error: "Missing build output",
      details: "Run `npm install` and `npm run build` before `npm start`.",
    });
    return;
  }

  sendFile(res, resolveDistPath(reqUrl.pathname));
});

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  server.listen(PORT, () => {
    console.log(`PulseCoin API server running at http://localhost:${PORT}`);
  });
}

export default server;
