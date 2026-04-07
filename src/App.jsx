import { memo, startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

const REFRESH_MS = 10000;
const WATCHLIST_KEY = "pulsecoin-react-watchlist";
const MAX_HISTORY_POINTS = 36;

function formatCurrency(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value < 1 ? 4 : 2,
  }).format(value || 0);
}

function formatCompactCurrency(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function formatCompactNumber(value) {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function formatPercent(value) {
  const amount = Number(value || 0);
  const sign = amount >= 0 ? "+" : "";
  return `${sign}${amount.toFixed(2)}%`;
}

function normalizeCoin(coin) {
  return {
    id: String(coin.id),
    rank: Number(coin.rank || 0),
    name: coin.name,
    symbol: String(coin.symbol || "").toUpperCase(),
    slug: coin.nameid || "",
    price: Number(coin.price_usd || 0),
    change24h: Number(coin.percent_change_24h || 0),
    marketCap: Number(coin.market_cap_usd || 0),
    volume24: Number(coin.volume24 || 0),
    supply: Number(coin.csupply || 0),
    image: `https://www.coinlore.com/img/25x25/${coin.nameid}.png`,
  };
}

function loadWatchlist() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(WATCHLIST_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Request failed with ${response.status}`);
  }

  return response.json();
}

function StatCard({ label, value, tone = "default" }) {
  return (
    <article className={`stat-card stat-card--${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function CoinListCard({ title, kicker, badge, coins, renderMeta, onSelect }) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="panel-kicker">{kicker}</p>
          <h2>{title}</h2>
        </div>
        <span className="panel-badge">{badge}</span>
      </div>
      <div className="stack-list">
        {coins.map((coin, index) => (
          <button
            key={`${title}-${coin.id}`}
            className="stack-button"
            type="button"
            onClick={() => onSelect(coin.id)}
          >
            <div className="stack-item-left">
              <span className="trend-rank">{index + 1}</span>
              <img className="coin-icon" src={coin.image} alt="" />
              <div className="stack-item-main">
                <strong>{coin.name}</strong>
                <span className="stack-symbol">{coin.symbol}</span>
              </div>
            </div>
            <div className="stack-meta">{renderMeta(coin)}</div>
          </button>
        ))}
      </div>
    </section>
  );
}

function buildChartPath(points, width, height, padding) {
  if (!points.length) {
    return "";
  }

  const prices = points.map((point) => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || max || 1;
  const innerWidth = width - padding * 2;
  const innerHeight = height - padding * 2;

  const safePoints =
    points.length === 1
      ? [
          { ...points[0], time: points[0].time - 1 },
          points[0],
        ]
      : points;

  return safePoints
    .map((point, index) => {
      const x = padding + (innerWidth * index) / Math.max(safePoints.length - 1, 1);
      const y = padding + innerHeight - ((point.price - min) / range) * innerHeight;
      return `${index === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");
}

function buildAreaPath(linePath, points, width, height, padding) {
  if (!linePath || !points.length) {
    return "";
  }

  const innerWidth = width - padding * 2;
  const firstX = padding;
  const lastX = padding + innerWidth;
  const baseline = height - padding;
  return `${linePath} L ${lastX} ${baseline} L ${firstX} ${baseline} Z`;
}

const LivePriceChart = memo(function LivePriceChart({ points }) {
  const width = 420;
  const height = 180;
  const padding = 14;
  const linePath = useMemo(() => buildChartPath(points, width, height, padding), [points]);
  const areaPath = useMemo(() => buildAreaPath(linePath, points, width, height, padding), [linePath, points]);
  const prices = points.map((point) => point.price);
  const min = prices.length ? Math.min(...prices) : 0;
  const max = prices.length ? Math.max(...prices) : 0;
  const trendUp = prices.at(-1) >= prices[0];

  if (!points.length) {
    return (
      <div className="chart-empty">
        <span>Collecting live price points...</span>
      </div>
    );
  }

  const latestPoint = points.at(-1);
  const firstPoint = points[0];
  const sampledMove = latestPoint && firstPoint ? ((latestPoint.price - firstPoint.price) / firstPoint.price) * 100 : 0;
  const trendLabel = points.length > 1 ? "Live sampled trend" : "Live chart warming up";

  return (
    <div className="chart-shell">
      <div className="chart-meta">
        <div className="chart-meta-copy">
          <span>{trendLabel}</span>
          <strong>{points.length} sample{points.length === 1 ? "" : "s"}</strong>
        </div>
        <div className="chart-meta-copy chart-meta-copy--right">
          <strong className={trendUp ? "positive" : "negative"}>{formatPercent(sampledMove)}</strong>
          <span>
            Range {formatCurrency(min)} to {formatCurrency(max)}
          </span>
        </div>
      </div>
      <svg className="chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Live price chart">
        <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} className="chart-grid-line" />
        <line x1={padding} y1={padding} x2={padding} y2={height - padding} className="chart-grid-line" />
        <defs>
          <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={trendUp ? "#5be7c4" : "#ff758f"} stopOpacity="0.28" />
            <stop offset="100%" stopColor={trendUp ? "#5be7c4" : "#ff758f"} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#chart-fill)" />
        <path
          d={linePath}
          fill="none"
          stroke={trendUp ? "#5be7c4" : "#ff758f"}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {points.length ? (
          <circle
            cx={width - padding}
            cy={(() => {
              const range = max - min || max || 1;
              const innerHeight = height - padding * 2;
              return padding + innerHeight - ((latestPoint.price - min) / range) * innerHeight;
            })()}
            r="4"
            fill={trendUp ? "#5be7c4" : "#ff758f"}
            className="chart-dot"
          />
        ) : null}
      </svg>
    </div>
  );
});

const MarketRow = memo(function MarketRow({
  coin,
  isActive,
  isSaved,
  flashState,
  onSelect,
  onToggleWatchlist,
}) {
  return (
    <tr className={isActive ? "row-active" : ""} onClick={() => onSelect(coin.id)}>
      <td className="coin-cell">
        <img className="coin-icon" src={coin.image} alt="" />
        <div>
          <strong className="coin-name">{coin.name}</strong>
          <span className="coin-symbol">{coin.symbol}</span>
        </div>
      </td>
      <td className={`coin-price flash-${flashState || "idle"}`}>{formatCurrency(coin.price)}</td>
      <td className={coin.change24h >= 0 ? "positive" : "negative"}>{formatPercent(coin.change24h)}</td>
      <td>{formatCompactCurrency(coin.marketCap)}</td>
      <td>{formatCompactCurrency(coin.volume24)}</td>
      <td>
        <button
          className={`watch-btn ${isSaved ? "is-active" : ""}`}
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleWatchlist(coin.id);
          }}
        >
          {isSaved ? "Saved" : "Save"}
        </button>
      </td>
    </tr>
  );
});

function App() {
  const [coins, setCoins] = useState([]);
  const [globalStats, setGlobalStats] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedCoin, setSelectedCoin] = useState(null);
  const [watchlist, setWatchlist] = useState(loadWatchlist);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Connecting to live market feed...");
  const [error, setError] = useState("");
  const [flashMap, setFlashMap] = useState({});
  const previousPricesRef = useRef({});
  const priceHistoryRef = useRef({});
  const [historyVersion, setHistoryVersion] = useState(0);
  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify(watchlist));
  }, [watchlist]);

  function appendHistoryPoint(coinId, price) {
    const currentHistory = priceHistoryRef.current[coinId] || [];
    const previousPoint = currentHistory.at(-1);
    if (previousPoint && previousPoint.price === price) {
      return false;
    }

    priceHistoryRef.current[coinId] = [...currentHistory, { price, time: Date.now() }].slice(-MAX_HISTORY_POINTS);
    return true;
  }

  useEffect(() => {
    let active = true;
    let flashTimeoutId = 0;

    async function loadDashboard() {
      try {
        setError("");
        const [tickersPayload, globalPayload] = await Promise.all([
          fetchJson("/api/tickers?start=0&limit=100"),
          fetchJson("/api/global"),
        ]);

        if (!active) {
          return;
        }

        const nextCoins = (tickersPayload.data || []).map(normalizeCoin);
        const nextFlashMap = {};

        nextCoins.forEach((coin) => {
          const previousPrice = previousPricesRef.current[coin.id];
          if (previousPrice !== undefined && previousPrice !== coin.price) {
            nextFlashMap[coin.id] = previousPrice < coin.price ? "up" : "down";
          }
          previousPricesRef.current[coin.id] = coin.price;

          appendHistoryPoint(coin.id, coin.price);
        });

        window.clearTimeout(flashTimeoutId);
        setCoins(nextCoins);
        setFlashMap(nextFlashMap);
        setGlobalStats(Array.isArray(globalPayload) ? globalPayload[0] : globalPayload);
        setStatus(
          `Live prices active • ${new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })}`
        );
        setSelectedId((current) => current || nextCoins[0]?.id || null);
        setHistoryVersion((version) => version + 1);

        flashTimeoutId = window.setTimeout(() => {
          if (active) {
            setFlashMap({});
          }
        }, 1400);
      } catch (loadError) {
        if (!active) {
          return;
        }
        setError(loadError.message);
        setStatus("Live feed offline");
      }
    }

    loadDashboard();
    const intervalId = window.setInterval(loadDashboard, REFRESH_MS);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.clearTimeout(flashTimeoutId);
    };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      return;
    }

    let active = true;

    async function loadCoinDetail() {
      try {
        const payload = await fetchJson(`/api/ticker/${selectedId}`);
        if (!active) {
          return;
        }

        const details = Array.isArray(payload) && payload[0] ? normalizeCoin(payload[0]) : null;
        setSelectedCoin(details);
        if (details && appendHistoryPoint(details.id, details.price)) {
          setHistoryVersion((version) => version + 1);
        }
      } catch {
        if (active) {
          setSelectedCoin(null);
        }
      }
    }

    loadCoinDetail();
    const intervalId = window.setInterval(loadCoinDetail, REFRESH_MS);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [selectedId]);

  const coinMap = useMemo(() => new Map(coins.map((coin) => [coin.id, coin])), [coins]);
  const normalizedQuery = deferredQuery.trim().toLowerCase();

  const filteredCoins = useMemo(() => {
    if (!normalizedQuery) {
      return coins;
    }

    return coins.filter((coin) => {
      return (
        coin.name.toLowerCase().includes(normalizedQuery) ||
        coin.symbol.toLowerCase().includes(normalizedQuery) ||
        coin.slug.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [coins, normalizedQuery]);

  const movers = useMemo(
    () => [...coins].sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h)).slice(0, 5),
    [coins]
  );

  const volumeLeaders = useMemo(
    () => [...coins].sort((a, b) => b.volume24 - a.volume24).slice(0, 8),
    [coins]
  );

  const savedIds = useMemo(() => new Set(watchlist), [watchlist]);

  const watchlistCoins = useMemo(
    () =>
      watchlist
        .map((id) => coinMap.get(id) || (selectedCoin?.id === id ? selectedCoin : null))
        .filter(Boolean)
        .filter((coin, index, array) => array.findIndex((entry) => entry.id === coin.id) === index),
    [watchlist, coinMap, selectedCoin]
  );

  const selectedHistory = useMemo(() => {
    return selectedId ? priceHistoryRef.current[selectedId] || [] : [];
  }, [selectedId, historyVersion]);

  const greenCount = useMemo(() => coins.filter((coin) => coin.change24h >= 0).length, [coins]);
  const marketMood = Number(globalStats?.mcap_change || 0) >= 0 ? "Risk-on" : "Mixed";

  function toggleWatchlist(coinId) {
    setWatchlist((current) => {
      if (current.includes(coinId)) {
        return current.filter((id) => id !== coinId);
      }

      return [coinId, ...current].slice(0, 8);
    });
  }

  return (
    <div className="page-shell">
      <div className="bg-orb bg-orb-a"></div>
      <div className="bg-orb bg-orb-b"></div>

      <header className="hero">
        <nav className="topbar">
          <div className="brand">
            <span className="brand-mark"></span>
            <span>PulseCoin Live</span>
          </div>
          <div className={`status-pill ${error ? "status-pill--offline" : ""}`}>
            <span className="status-dot"></span>
            <span>{status}</span>
          </div>
        </nav>

        <div className="hero-grid">
          <section className="panel hero-copy">
            <p className="eyebrow">React + Vite crypto tracker</p>
            <h1>Track active prices with a free live feed.</h1>
            <p className="hero-text">
              Follow the top 100 coins, scan movers, search instantly, and keep a
              watchlist while prices refresh every 10 seconds.
            </p>

            <label className="searchbar">
              <span className="sr-only">Search coins</span>
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  const nextValue = event.target.value;
                  startTransition(() => {
                    setQuery(nextValue);
                  });
                }}
                placeholder="Search Bitcoin, ETH, Solana..."
              />
            </label>

            <div className="hero-metrics">
              <StatCard label="Market mood" value={marketMood} tone="accent" />
              <StatCard label="24h green" value={`${greenCount}/${coins.length || 0}`} />
              <StatCard label="Global cap" value={formatCompactCurrency(globalStats?.total_mcap)} />
              <StatCard label="24h volume" value={formatCompactCurrency(globalStats?.total_volume)} />
            </div>
          </section>

          <section className="panel detail-panel">
            <div className="panel-header">
              <div>
                <p className="panel-kicker">Selected coin</p>
                <h2>{selectedCoin?.name || "Loading coin..."}</h2>
              </div>
              <span className="panel-badge">{selectedCoin?.symbol || "LIVE"}</span>
            </div>

            {selectedCoin ? (
              <div className="detail-body">
                <div className="detail-price">
                  <strong>{formatCurrency(selectedCoin.price)}</strong>
                  <span className={selectedCoin.change24h >= 0 ? "positive" : "negative"}>
                    {formatPercent(selectedCoin.change24h)}
                  </span>
                </div>
                <div className="detail-headline">
                  <div className="detail-headline-chip">
                    <span>Live status</span>
                    <strong>Sampling every 10s</strong>
                  </div>
                  <div className="detail-headline-chip">
                    <span>Symbol</span>
                    <strong>{selectedCoin.symbol}</strong>
                  </div>
                  <div className="detail-headline-chip">
                    <span>Last rank</span>
                    <strong>#{selectedCoin.rank}</strong>
                  </div>
                </div>
                <div className="detail-grid">
                  <div>
                    <span>Rank</span>
                    <strong>#{selectedCoin.rank}</strong>
                  </div>
                  <div>
                    <span>Market cap</span>
                    <strong>{formatCompactCurrency(selectedCoin.marketCap)}</strong>
                  </div>
                  <div>
                    <span>Volume</span>
                    <strong>{formatCompactCurrency(selectedCoin.volume24)}</strong>
                  </div>
                  <div>
                    <span>Supply</span>
                    <strong>{formatCompactNumber(selectedCoin.supply)}</strong>
                  </div>
                </div>
                <LivePriceChart points={selectedHistory} />
                <button
                  className={`watch-btn ${savedIds.has(selectedCoin.id) ? "is-active" : ""}`}
                  type="button"
                  onClick={() => toggleWatchlist(selectedCoin.id)}
                >
                  {savedIds.has(selectedCoin.id) ? "Saved to watchlist" : "Save to watchlist"}
                </button>
              </div>
            ) : (
              <div className="empty-state">
                <h3>No coin selected</h3>
                <p>Pick a coin from the market board to see its active detail panel.</p>
              </div>
            )}
          </section>
        </div>
      </header>

      <main className="dashboard">
        <section className="grid-two">
          <CoinListCard
            title="Volume leaders"
            kicker="Most active"
            badge="Top 8"
            coins={volumeLeaders}
            onSelect={setSelectedId}
            renderMeta={(coin) => (
              <>
                <strong>{formatCompactCurrency(coin.volume24)}</strong>
                <span className={coin.change24h >= 0 ? "positive" : "negative"}>
                  {formatPercent(coin.change24h)}
                </span>
              </>
            )}
          />

          <CoinListCard
            title="Top movers"
            kicker="Momentum board"
            badge="24h"
            coins={movers}
            onSelect={setSelectedId}
            renderMeta={(coin) => (
              <>
                <strong>{formatCurrency(coin.price)}</strong>
                <span className={coin.change24h >= 0 ? "positive" : "negative"}>
                  {formatPercent(coin.change24h)}
                </span>
              </>
            )}
          />
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Watchlist</p>
              <h2>Saved coins</h2>
            </div>
            <button className="ghost-btn" type="button" onClick={() => setWatchlist([])}>
              Clear all
            </button>
          </div>

          {watchlistCoins.length ? (
            <div className="stack-list">
              {watchlistCoins.map((coin) => (
                <button
                  key={`watch-${coin.id}`}
                  className="watch-row"
                  type="button"
                  onClick={() => setSelectedId(coin.id)}
                >
                  <div className="stack-item-left">
                    <img className="coin-icon" src={coin.image} alt="" />
                    <div className="stack-item-main">
                      <strong>{coin.name}</strong>
                      <span className="stack-symbol">{coin.symbol}</span>
                    </div>
                  </div>
                  <div className="stack-meta">
                    <strong>{formatCurrency(coin.price)}</strong>
                    <span className={coin.change24h >= 0 ? "positive" : "negative"}>
                      {formatPercent(coin.change24h)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <h3>No saved coins yet</h3>
              <p>Pick a coin and save it to keep a quick shortlist here.</p>
            </div>
          )}
        </section>

        <section className="panel market-panel">
          <div className="panel-header market-header">
            <div>
              <p className="panel-kicker">Market board</p>
              <h2>Top 100 cryptocurrencies</h2>
            </div>
            <p className="market-caption">
              Free live data from CoinLore. Prices pulse when a refresh changes them.
            </p>
          </div>

          {error ? (
            <div className="empty-state">
              <h3>Live data unavailable</h3>
              <p>{error}</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Coin</th>
                    <th>Price</th>
                    <th>24h</th>
                    <th>Market Cap</th>
                    <th>Volume</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCoins.map((coin) => (
                    <MarketRow
                      key={coin.id}
                      coin={coin}
                      isActive={selectedId === coin.id}
                      isSaved={savedIds.has(coin.id)}
                      flashState={flashMap[coin.id]}
                      onSelect={setSelectedId}
                      onToggleWatchlist={toggleWatchlist}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
