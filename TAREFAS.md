# Tarefas da proposta DIAM · main 71c63f6

Cada ponto corresponde a uma issue. Todas as funcionalidades privadas devem recusar acesso anónimo e isolar os dados de cada utilizador.

1. **Criar a página institucional pública** — Apresentar o projeto, funcionalidades e conteúdos informativos em /, com acesso ao registo e login.
2. **Criar TransactionCategory** — Migrar nome e tipo de movimento e inicializar Alimentação, Habitação, Transportes, Lazer, Outros e uma categoria de receita.
3. **Criar FinancialTransaction** — Migrar utilizador, categoria, valor decimal, data, descrição e data de criação.
4. **Implementar a API de movimentos** — Permitir criar, consultar e editar receitas e despesas próprias. Testar com duas contas.
5. **Criar a página de movimentos** — Listar, registar e editar movimentos em React com validação dos campos.
6. **Calcular o resumo mensal na API** — Filtrar por mês, ano e utilizador. Devolver receitas, despesas, saldo e percentagens por categoria de despesa. Tratar meses sem despesas.
7. **Apresentar o orçamento mensal no painel** — Permitir escolher o mês e mostrar totais, saldo e distribuição percentual atualizados após edições.
8. **Alargar o modelo e a API da carteira** — Distinguir imobiliário, commodities e poupanças. Permitir vários ativos sem ticker e expor data de compra e montante investido a partir das operações. Preservar posições existentes.
9. **Consolidar as quatro classes na interface** — Permitir registo manual sem cotação e incluir imóveis, ações, commodities e poupanças nos totais sem duplicações.
10. **Implementar a API de comparação com yfinance** — Aceitar dois símbolos, juntar EBITDA e Enterprise Value ao P/E e capitalização existentes e distinguir valores indisponíveis de zero.
11. **Registar comparações em StockComparisonLog** — Migrar utilizador, dois símbolos e instante. Guardar um registo por comparação bem-sucedida.
12. **Criar o comparador em React** — Selecionar duas ações e mostrar as quatro métricas lado a lado, incluindo erros de símbolo inválido.
13. **Disponibilizar notícias via yfinance na API** — Devolver título, fonte, data e ligação. Tratar falhas do fornecedor.
14. **Criar o feed de notícias em React** — Mostrar notícias financeiras com ligações e estados de carregamento, erro e lista vazia. O widget TradingView atual é específico de cada ativo.
