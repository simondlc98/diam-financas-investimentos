// Etiquetas e cores dos badges por tipo de ativo
export const ASSET_TYPE_LABELS = {
  stock: { text: 'Ações', color: 'success' },
  real_estate: { text: 'Imobiliário', color: 'info' },
  commodity: { text: 'Commodities', color: 'warning' },
  savings: { text: 'Poupanças', color: 'primary' },
  crypto: { text: 'Cripto', color: 'warning' },
  other: { text: 'Outros Ativos', color: 'primary' },
}

// Opções de tipo de ativo para formulários e seletores
export const ASSET_TYPE_OPTIONS = [
  { value: 'stock', label: 'Ações' },
  { value: 'commodity', label: 'Commodities' },
  { value: 'crypto', label: 'Cripto' },
  { value: 'other', label: 'Outros Ativos' },
]

// Perfis de risco disponíveis no onboarding e definições
export const RISK_OPTIONS = [
  {
    value: 'conservative',
    title: 'Conservador',
    description: 'Prioriza segurança, estabilidade e menor risco.',
  },
  {
    value: 'moderate',
    title: 'Moderado',
    description: 'Equilíbrio entre crescimento em ações e estabilidade de longo prazo.',
  },
  {
    value: 'aggressive',
    title: 'Agressivo',
    description: 'Foco em máximo crescimento, ações tecnológicas e criptomoedas.',
  },
]

// Mapa de valor -> título para os perfis de risco
export const RISK_LABELS = Object.fromEntries(
  RISK_OPTIONS.map((opt) => [opt.value, opt.title]),
)

// Cores dos badges de ação na sugestão de carteira (Monte Carlo)
export const ACTION_COLORS = {
  'Acima do atual': 'success',
  'Abaixo do atual': 'warning',
  'Em linha': 'secondary',
  Simulado: 'info',
}

// Métricas fundamentais exibidas na comparação de ações
export const COMPARISON_METRICS = [
  { key: 'pe_ratio', label: 'P/E', description: 'Preço por ação / lucro por ação' },
  { key: 'market_cap', label: 'Capitalização bolsista', description: 'Valor de mercado das ações' },
  { key: 'ebitda', label: 'EBITDA', description: 'Resultado antes de juros, impostos, depreciações e amortizações' },
  { key: 'enterprise_value', label: 'Enterprise Value', description: 'Valor total da empresa' },
]

// Validação de formato para tickers de mercado
export const SYMBOL_PATTERN = /^[A-Z0-9.\-^=]{1,20}$/

// Cores das duas ações comparadas
export const COMPARISON_COLORS = ['var(--ft-green)', '#82b8ff']

// Abreviaturas dos meses para os gráficos de finanças
export const MONTH_LABELS = 'Jan Fev Mar Abr Mai Jun Jul Ago Set Out Nov Dez'.split(' ')

// Paleta de cores para categorias de receitas e despesas
export const FINANCE_CHART_COLORS = [
  '#7ba7ff', '#ffc075', '#b598fa', '#4ad9c9', '#f88fb3', '#b5f86b', '#eee079',
  '#bf987e', '#91d8ff', '#f87d70', '#9a9fec', '#6eb783', '#eb92f8', '#89b4ba',
  '#ffa340', '#9dc855', '#dc739b', '#cfb874', '#58bcef', '#b78de0', '#9ea4b0',
]

// URL base dos scripts de embed do TradingView
export const TV_BASE = 'https://s3.tradingview.com/external-embedding/'

// Configuração padrão partilhada pelos widgets do TradingView
export const TV_BASE_CONFIG = {
  width: '100%',
  locale: 'pt',
  colorTheme: 'dark',
  isTransparent: true,
}
