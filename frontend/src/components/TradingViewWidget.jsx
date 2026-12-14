import { useEffect, useRef } from 'react'

function TradingViewWidget({ scriptSrc, config, height }) {
  const containerRef = useRef(null)

  useEffect(() => {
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
    script.innerHTML = JSON.stringify(config)
    container.appendChild(script)

    return () => {
      container.innerHTML = ''
    }
  }, [scriptSrc, config])

  return (
    <div
      className="tradingview-widget-container"
      ref={containerRef}
      style={height ? { height: `${height}px` } : undefined}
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
