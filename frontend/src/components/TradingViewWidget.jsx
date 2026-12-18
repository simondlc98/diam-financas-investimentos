import { useEffect, useState } from 'react'
import { TV_BASE, TV_BASE_CONFIG } from '../utils/constants'

function TradingViewWidget({ scriptName, config, height }) {
  const [container, setContainer] = useState(null)
  const [inView, setInView] = useState(
    () => typeof IntersectionObserver === 'undefined',
  )
  const [loadError, setLoadError] = useState(false)
  const configJson = JSON.stringify({
    ...TV_BASE_CONFIG,
    ...(height ? { height } : {}),
    ...config,
  })

  useEffect(() => {
    if (!container) return

    if (!inView) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setInView(true)
            observer.disconnect()
          }
        },
        { rootMargin: '150px' },
      )
      observer.observe(container)
      return () => observer.disconnect()
    }

    container.innerHTML = ''
    const widgetDiv = document.createElement('div')
    widgetDiv.className = 'tradingview-widget-container__widget'
    if (height) {
      widgetDiv.style.height = '100%'
      widgetDiv.style.width = '100%'
    }
    container.appendChild(widgetDiv)

    const script = document.createElement('script')
    script.src = `${TV_BASE}${scriptName}`
    script.type = 'text/javascript'
    script.async = true
    script.innerHTML = configJson
    script.onerror = () => setLoadError(true)
    container.appendChild(script)

    return () => {
      container.innerHTML = ''
    }
  }, [inView, container, scriptName, configJson, height])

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
      ref={setContainer}
      style={
        height ? { height: `${height}px`, overflow: 'hidden' } : undefined
      }
    />
  )
}

export function TradingViewSymbolInfo({ symbol }) {
  return (
    <TradingViewWidget
      scriptName="embed-widget-symbol-info.js"
      config={{ symbol }}
    />
  )
}

export function TradingViewSingleTicker({ symbol }) {
  return (
    <TradingViewWidget
      scriptName="embed-widget-single-quote.js"
      height={84}
      config={{ symbol }}
    />
  )
}

export function TradingViewAdvancedChart({ symbol }) {
  return (
    <TradingViewWidget
      scriptName="embed-widget-advanced-chart.js"
      height={620}
      config={{
        symbol,
        interval: 'D',
        timezone: 'Europe/Lisbon',
        theme: 'dark',
        style: '1',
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
      scriptName="embed-widget-timeline.js"
      height={420}
      config={{
        feedMode: 'symbol',
        symbol,
        displayMode: 'regular',
      }}
    />
  )
}

export function TradingViewFundamentalData({ symbol }) {
  return (
    <TradingViewWidget
      scriptName="embed-widget-financials.js"
      height={520}
      config={{
        symbol,
        displayMode: 'regular',
      }}
    />
  )
}

export function TradingViewCompanyProfile({ symbol }) {
  return (
    <TradingViewWidget
      scriptName="embed-widget-symbol-profile.js"
      height={420}
      config={{ symbol }}
    />
  )
}

export function TradingViewMarketOverview({ assets }) {
  const toTvItem = (item) => ({
    s: item.tradingview_symbol || item.ticker,
    d: `${String(item.ticker || '').replaceAll('-', '.')} — ${item.name}`,
  })

  const categories = [
    ['Ações', 'stock'],
    ['Cripto', 'crypto'],
    ['Outros', 'other'],
  ]

  const tabs = [
    { title: 'Todos', symbols: assets.map(toTvItem) },
    ...categories
      .map(([title, type]) => ({
        title,
        symbols: assets.filter((a) => a.asset_type === type).map(toTvItem),
      }))
      .filter((tab) => tab.symbols.length > 0),
  ]

  return (
    <TradingViewWidget
      scriptName="embed-widget-market-overview.js"
      height={720}
      config={{
        dateRange: '1M',
        showChart: true,
        largeChartUrl: '',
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

export function TradingViewComparisonChart({ symbols, range = '12M' }) {
  const [primary, ...others] = symbols.filter(Boolean)
  if (!primary) return null

  return (
    <TradingViewWidget
      scriptName="embed-widget-advanced-chart.js"
      height={420}
      config={{
        symbol: primary,
        compareSymbols: others.map((symbol) => ({
          symbol,
          position: 'SameScale',
        })),
        range,
        timezone: 'Europe/Lisbon',
        theme: 'dark',
        style: '2',
        backgroundColor: '#191c22',
        gridColor: 'rgba(43, 48, 56, 0.5)',
        allow_symbol_change: false,
        save_image: false,
        hide_side_toolbar: true,
        support_host: 'https://www.tradingview.com',
      }}
    />
  )
}

export function TradingViewTickerTape({ symbols }) {
  return (
    <TradingViewWidget
      scriptName="embed-widget-ticker-tape.js"
      height={46}
      config={{
        symbols,
        showSymbolLogo: true,
        displayMode: 'compact',
      }}
    />
  )
}
