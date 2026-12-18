export const ASSET_TYPE_LABELS = {
  stock: { text: 'Ações', color: 'success' },
  real_estate: { text: 'Imobiliário', color: 'info' },
  commodity: { text: 'Commodities', color: 'warning' },
  savings: { text: 'Poupanças', color: 'primary' },
  crypto: { text: 'Cripto', color: 'warning' },
  other: { text: 'Outros Ativos', color: 'primary' },
}

export const ASSET_TYPE_OPTIONS = [
  { value: 'stock', label: 'Ações' },
  { value: 'commodity', label: 'Commodities' },
  { value: 'crypto', label: 'Cripto' },
  { value: 'other', label: 'Outros Ativos' },
]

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

export const RISK_LABELS = Object.fromEntries(
  RISK_OPTIONS.map((opt) => [opt.value, opt.title]),
)
