from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch

from django.contrib.auth.models import User
from django.utils import timezone
from rest_framework.test import APITestCase
from yfinance.exceptions import YFRateLimitError

from core.models import StockComparisonLog, StockDailyHistory


class StockComparisonTests(APITestCase):
    url = "/api/market/compare/"
    payload = {"ticker_a": " aapl ", "ticker_b": "msft"}

    def setUp(self):
        self.sync = self.enterContext(patch("core.services.comparison.sync_stock_history"))
        self.user = User.objects.create_user(username="investor")

    @patch("core.services.comparison.yf.Ticker")
    def test_authentication_and_validation(self, ticker):
        response = self.client.post(self.url, self.payload, format="json")
        self.assertIn(response.status_code, [401, 403])
        self.client.force_authenticate(self.user)
        for invalid in (
            {},
            {"ticker_a": "AAPL", "ticker_b": "!"},
            {"ticker_a": "AAPL", "ticker_b": "aapl"},
            {"ticker_a": "AAPL", "ticker_b": "A" * 21},
        ):
            response = self.client.post(self.url, invalid, format="json")
            self.assertEqual(response.status_code, 400)
        ticker.assert_not_called()
        self.assertFalse(StockComparisonLog.objects.exists())

    @patch("core.services.comparison.yf.Ticker")
    def test_comparison_preserves_zero_missing_and_negative_metrics(self, ticker):
        infos = {
            "AAPL": {
                "symbol": "AAPL", "shortName": "Apple", "quoteType": "EQUITY",
                "currency": "USD", "trailingPE": 0, "marketCap": 123456789,
                "ebitda": -100, "enterpriseValue": 0,
            },
            "MSFT": {
                "symbol": "MSFT", "quoteType": "EQUITY",
                "trailingPE": float("nan"), "enterpriseValue": float("inf"),
            },
        }
        ticker.side_effect = lambda symbol: SimpleNamespace(info=infos[symbol])
        self.client.force_authenticate(self.user)
        response = self.client.post(self.url, self.payload, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"history": None, "stocks": [
            {"ticker": "AAPL", "name": "Apple", "currency": "USD", "pe_ratio": 0,
             "market_cap": 123456789, "ebitda": -100, "enterprise_value": 0},
            {"ticker": "MSFT", "name": "MSFT", "currency": None, "pe_ratio": None,
             "market_cap": None, "ebitda": None, "enterprise_value": None},
        ]})

    @patch("core.services.comparison.yf.Ticker")
    def test_each_successful_comparison_is_logged_for_the_authenticated_user(self, ticker):
        ticker.side_effect = lambda symbol: SimpleNamespace(info={"symbol": symbol})
        other_user = User.objects.create_user(username="other_investor")
        before = timezone.now()

        self.client.force_authenticate(self.user)
        for _ in range(2):
            self.assertEqual(self.client.post(self.url, self.payload, format="json").status_code, 200)
        self.client.force_authenticate(other_user)
        self.assertEqual(self.client.post(self.url, self.payload, format="json").status_code, 200)

        self.assertEqual(StockComparisonLog.objects.count(), 3)
        self.assertEqual(self.user.stock_comparisons.count(), 2)
        self.assertEqual(other_user.stock_comparisons.count(), 1)
        for log in StockComparisonLog.objects.all():
            self.assertEqual((log.ticker_a, log.ticker_b), ("AAPL", "MSFT"))
            self.assertTrue(before <= log.created_at <= timezone.now())

    @patch("core.services.comparison.yf.Ticker")
    def test_unknown_symbol_and_non_stock(self, ticker):
        self.client.force_authenticate(self.user)
        for info in ({}, {"symbol": "MSFT", "quoteType": "ETF"}):
            ticker.side_effect = [
                SimpleNamespace(info={"symbol": "AAPL"}),
                SimpleNamespace(info=info),
            ]
            response = self.client.post(self.url, self.payload, format="json")
            self.assertEqual(response.status_code, 404)
            self.assertEqual(response.data["ticker"], "MSFT")
        self.assertFalse(StockComparisonLog.objects.exists())

    @patch("core.services.comparison.yf.Ticker", side_effect=YFRateLimitError())
    def test_provider_failure(self, ticker):
        self.client.force_authenticate(self.user)
        response = self.client.post(self.url, self.payload, format="json")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data["ticker"], "AAPL")
        self.assertFalse(StockComparisonLog.objects.exists())

    @patch("core.services.comparison.yf.Ticker")
    def test_provider_failure_on_second_stock_does_not_log_partial_comparison(self, ticker):
        ticker.side_effect = [SimpleNamespace(info={"symbol": "AAPL"}), YFRateLimitError()]
        self.client.force_authenticate(self.user)
        response = self.client.post(self.url, self.payload, format="json")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data["ticker"], "MSFT")
        self.assertFalse(StockComparisonLog.objects.exists())

    @patch("core.services.comparison.yf.Ticker")
    def test_comparison_uses_common_optimizer_history_in_request_order(self, ticker):
        ticker.side_effect = lambda symbol: SimpleNamespace(info={"symbol": symbol})
        self.client.force_authenticate(self.user)
        start = timezone.localdate() - timedelta(days=50)
        for symbol, days in [("MSFT", range(50)), ("AAPL", range(3, 45))]:
            for day in days:
                StockDailyHistory.objects.create(
                    ticker=symbol, date=start + timedelta(days=day),
                    close_price=100 if symbol == "MSFT" else 100 + day,
                    open_price=100, high_price=150, low_price=100,
                )
        result = self.client.post(self.url, {"ticker_a": "MSFT", "ticker_b": "AAPL"}, format="json")
        history = result.json()["history"]
        self.assertEqual(self.sync.call_count, 2)
        self.assertEqual(history["points"][0], [(start + timedelta(days=3)).isoformat(), 100, 103])
        self.assertEqual(history["points"][-1][2], 144)
        self.assertTrue(history["stale"])
        year = history["windows"]["12"]
        self.assertIsNone(year["correlation"])
        self.assertIsNone(year["metrics"]["MSFT"]["sharpe"])
        self.assertEqual(year["metrics"]["MSFT"]["volatility"], 0)
        self.assertAlmostEqual(year["metrics"]["AAPL"]["annual_return"],
                               sum(1 / i for i in range(103, 144)) / 41 * 25200)
        self.assertGreater(history["windows"]["1"]["start"], year["start"])
