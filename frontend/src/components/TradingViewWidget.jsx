import { useEffect, useRef, useState } from 'react'

function TradingViewWidget({ scriptSrc, config, height }) {
  const containerRef = useRef(null)
  const [inView, setInView] = useState(
    () => typeof IntersectionObserver === 'undefined',
  )
  const [loadError, setLoadError] = useState(false)
  const configJson = JSON.stringify(config)

  useEffect(() => {
    if (inView) return
    const el = containerRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true)
          observer.disconnect()
        }
      },
      { rootMargin: '150px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [inView])

  useEffect(() => {
    if (!inView) return
    const container = containerRef.current
    if (!container) return

    container.innerHTML = ''
    const widgetDiv = document.createElement('div')
    widgetDiv.className = 'tradingview-widget-container__widget'
    if (height) {
      widgetDiv.style.height = '100%'
      widgetDiv.style.width = '100%'
    }
    container.appendChild(widgetDiv)

    const script = document.createElement('script')
    script.src = scriptSrc
    script.type = 'text/javascript'
    script.async = true
    script.innerHTML = configJson
    script.onerror = () => setLoadError(true)
    container.appendChild(script)

    return () => {
      container.innerHTML = ''
    }
  }, [inView, scriptSrc, configJson, height])

  if (loadError) {
    return (
      <div
        className="d-flex align-items-center justify-content-center fintrack-muted small px-3"
        style={height ? { height: `${height}px` } : { minHeight: '46px' }}
      >
        Não foi possível carregar o widget de mercado em tempo real.
      </div>
    )
  }

  return (
    <div
      className="tradingview-widget-container"
      ref={containerRef}
      style={
        height ? { height: `${height}px`, overflow: 'hidden' } : undefined
      }
    />
  )
}

export function TradingViewSymbolInfo({ symbol }) {
  return (
    <TradingViewWidget
      scriptSrc="https://s3.tradingview.com/external-embedding/embed-widget-symbol-info.js"
      config={{
        symbol,
        width: '100%',
        locale: 'pt',
        colorTheme: 'dark',
        isTransparent: true,
      }}
    />
  )
}

export function TradingViewSingleTicker({ symbol }) {
  return (
    <TradingViewWidget
      scriptSrc="https://s3.tradingview.com/external-embedding/embed-widget-single-quote.js"
      height={84}
      config={{
        symbol,
        width: '100%',
        height: 84,
        isTransparent: true,
        colorTheme: 'dark',
        locale: 'pt',
      }}
    />
  )
}

export function TradingViewAdvancedChart({ symbol }) {
  return (
    <TradingViewWidget
      scriptSrc="https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js"
      height={620}
      config={{
        width: '100%',
        height: 620,
        symbol,
        interval: 'D',
        timezone: 'Europe/Lisbon',
        theme: 'dark',
        style: '1',
        locale: 'pt',
        backgroundColor: '#191c22',
        gridColor: 'rgba(43, 48, 56, 0.5)',
        allow_symbol_change: false,
        save_image: false,
        support_host: 'https://www.tradingview.com',
      }}
    />
  )
}

export function TradingViewSymbolNews({ symbol }) {
  return (
    <TradingViewWidget
      scriptSrc="https://s3.tradingview.com/external-embedding/embed-widget-timeline.js"
      height={420}
      config={{
        feedMode: 'symbol',
        symbol,
        isTransparent: true,
        displayMode: 'regular',
        width: '100%',
        height: 420,
        colorTheme: 'dark',
        locale: 'pt',
      }}
    />
  )
}

export function TradingViewFundamentalData({ symbol }) {
  return (
    <TradingViewWidget
      scriptSrc="https://s3.tradingview.com/external-embedding/embed-widget-financials.js"
      height={520}
      config={{
        isTransparent: true,
        displayMode: 'regular',
        width: '100%',
        height: 520,
        colorTheme: 'dark',
        symbol,
        locale: 'pt',
      }}
    />
  )
}

export function TradingViewCompanyProfile({ symbol }) {
  return (
    <TradingViewWidget
      scriptSrc="https://s3.tradingview.com/external-embedding/embed-widget-symbol-profile.js"
      height={420}
      config={{
        width: '100%',
        height: 420,
        isTransparent: true,
        colorTheme: 'dark',
        symbol,
        locale: 'pt',
      }}
    />
  )
}

export function TradingViewMarketOverview({ assets }) {
  const toTvItem = (item) => ({
    s: item.tradingview_symbol || item.ticker,
    d: `${String(item.ticker || '').replaceAll('-', '.')} — ${item.name}`,
  })

  const tabs = [
    {
      title: 'Todos',
      symbols: assets.map(toTvItem),
    },
  ]

  const stocks = assets.filter((a) => a.asset_type === 'stock')
  if (stocks.length > 0) {
    tabs.push({ title: 'Ações', symbols: stocks.map(toTvItem) })
  }

  const cryptos = assets.filter((a) => a.asset_type === 'crypto')
  if (cryptos.length > 0) {
    tabs.push({ title: 'Cripto', symbols: cryptos.map(toTvItem) })
  }

  const others = assets.filter((a) => a.asset_type === 'other')
  if (others.length > 0) {
    tabs.push({ title: 'Outros', symbols: others.map(toTvItem) })
  }

  return (
    <TradingViewWidget
      scriptSrc="https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js"
      height={720}
      config={{
        colorTheme: 'dark',
        dateRange: '1M',
        showChart: true,
        locale: 'pt',
        width: '100%',
        height: 720,
        largeChartUrl: '',
        isTransparent: true,
        showSymbolLogo: true,
        showFloatingTooltip: false,
        plotLineColorGrowing: 'rgba(181, 248, 107, 1)',
        plotLineColorFalling: 'rgba(255, 82, 95, 1)',
        gridLineColor: 'rgba(43, 48, 56, 0)',
        scaleFontColor: 'rgba(146, 152, 163, 1)',
        belowLineFillColorGrowing: 'rgba(181, 248, 107, 0.12)',
        belowLineFillColorFalling: 'rgba(255, 82, 95, 0.12)',
        belowLineFillColorGrowingBottom: 'rgba(181, 248, 107, 0)',
        belowLineFillColorFallingBottom: 'rgba(255, 82, 95, 0)',
        symbolActiveColor: 'rgba(181, 248, 107, 0.12)',
        tabs,
      }}
    />
  )
}

export function TradingViewTickerTape({ symbols }) {
  return (
    <TradingViewWidget
      scriptSrc="https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js"
      height={46}
      config={{
        symbols,
        showSymbolLogo: true,
        isTransparent: true,
        displayMode: 'compact',
        colorTheme: 'dark',
        locale: 'pt',
      }}
    />
  )
}
