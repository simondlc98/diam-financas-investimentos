from datetime import date, timedelta
from decimal import Decimal
from unittest.mock import MagicMock, patch

import numpy as np
import pandas as pd
from django.contrib.auth.models import User
from django.core.cache import cache
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from .market import sync_all_stocks_history, sync_stock_history
from .models import (
    AssetOperation,
    MarketQuoteCache,
    PortfolioAsset,
    StockDailyHistory,
    UserProfile,
    to_tradingview_symbol,
)
from .optimization import run_monte_carlo_optimization


class AuthAndOnboardingTests(APITestCase):
    def tearDown(self):
        cache.clear()
        super().tearDown()

    def test_auth_flow_httponly_cookie_expiry_and_throttling(self):
        reg = self.client.post(
            reverse("auth-register"),
            {"username": "andre", "email": "andre@example.com", "password": "secret123"},
            format="json",
        )
        self.assertEqual(reg.status_code, status.HTTP_201_CREATED)
        self.assertNotIn("token", reg.data)
        self.assertNotIn("auth_token", reg.cookies)
        self.assertFalse(reg.data["user"]["onboarding_completed"])

        bad_login = self.client.post(
            reverse("auth-login"),
            {"username": "andre", "password": "wrong"},
            format="json",
        )
        self.assertEqual(bad_login.status_code, status.HTTP_400_BAD_REQUEST)

        ok_login = self.client.post(
            reverse("auth-login"),
            {"username": "andre", "password": "secret123"},
            format="json",
        )
        self.assertEqual(ok_login.status_code, status.HTTP_200_OK)
        self.assertIn("auth_token", ok_login.cookies)
        self.assertTrue(ok_login.cookies["auth_token"]["httponly"])

        # Cookie authenticates subsequent requests without Authorization header
        me = self.client.get(reverse("auth-me"))
        self.assertEqual(me.status_code, status.HTTP_200_OK)
        self.assertEqual(me.data["username"], "andre")

        bad_patch = self.client.patch(
            reverse("auth-me"), {"email": "nao-e-um-email"}, format="json"
        )
        self.assertEqual(bad_patch.status_code, status.HTTP_400_BAD_REQUEST)

        # Expired token is rejected and deleted
        token = Token.objects.get(user__username="andre")
        Token.objects.filter(pk=token.pk).update(
            created=timezone.now() - timedelta(hours=25)
        )
        self.assertEqual(
            self.client.get(reverse("auth-me")).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertFalse(Token.objects.filter(pk=token.pk).exists())

        # Register rate limit (5/min) triggers 429
        for idx in range(5):
            self.client.post(
                reverse("auth-register"),
                {"username": f"spam_{idx}", "password": "password123"},
                format="json",
            )
        throttled = self.client.post(
            reverse("auth-register"),
            {"username": "spam_final", "password": "password123"},
            format="json",
        )
        self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_onboarding_runs_only_once_and_saves_assets(self):
        self.client.post(
            reverse("auth-register"),
            {"username": "sofia", "password": "password123"},
            format="json",
        )
        self.client.post(
            reverse("auth-login"),
            {"username": "sofia", "password": "password123"},
            format="json",
        )

        payload = {
            "risk_profile": "aggressive",
            "assets": [
                {
                    "ticker": "AAPL",
                    "name": "Apple Inc.",
                    "asset_type": "stock",
                    "quantity": "10",
                    "purchase_price": "150.00",
                    "notes": "Longo prazo",
                }
            ],
        }
        first = self.client.post(reverse("onboarding-complete"), payload, format="json")
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertTrue(first.data["user"]["onboarding_completed"])
        self.assertEqual(first.data["user"]["risk_profile"], "aggressive")
        self.assertEqual(PortfolioAsset.objects.filter(user__username="sofia").count(), 1)

        second = self.client.post(reverse("onboarding-complete"), payload, format="json")
        self.assertEqual(second.status_code, status.HTTP_400_BAD_REQUEST)


class PortfolioAndMarketTests(APITestCase):
    @patch("core.views.fetch_ticker_info")
    def test_create_asset_quote_and_tradingview_symbol_mapping(self, mock_fetch):
        def fake_fetch(symbol):
            data = {
                "BRK-A": {
                    "ticker": "BRK-A",
                    "name": "Berkshire Hathaway",
                    "current_price": 650000.0,
                    "currency": "USD",
                    "exchange": "NYQ",
                },
                "ETH-USD": {
                    "ticker": "ETH-USD",
                    "name": "Ethereum USD",
                    "current_price": 3200.0,
                    "currency": "USD",
                },
            }.get(symbol)
            if data:
                MarketQuoteCache.objects.update_or_create(ticker=symbol, defaults={"data": data})
            return data

        mock_fetch.side_effect = fake_fetch

        user = User.objects.create_user(username="diogo", password="password123")
        token = Token.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

        quote = self.client.get(reverse("market-quote"), {"ticker": "BRK-A"})
        self.assertEqual(quote.status_code, status.HTTP_200_OK)
        self.assertEqual(quote.data["current_price"], 650000.0)

        # Reject malformed/oversized ticker and out-of-range numeric inputs
        self.assertEqual(
            self.client.get(reverse("market-quote"), {"ticker": "INVALID TICKER!!"}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.post(
                reverse("asset-create"),
                {"ticker": "BRK-A", "asset_type": "stock", "quantity": "1000000001", "purchase_price": "10"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Asset creation uses cached quote without calling fetch_ticker_info again
        brk = self.client.post(
            reverse("asset-create"),
            {"ticker": "BRK-A", "asset_type": "stock", "quantity": "1", "purchase_price": "600000"},
            format="json",
        )
        self.assertEqual(brk.status_code, status.HTTP_201_CREATED)
        self.assertEqual(brk.data["tradingview_symbol"], "NYSE:BRK.A")
        self.assertEqual(mock_fetch.call_count, 1)

        MarketQuoteCache.objects.update_or_create(
            ticker="ETH-USD",
            defaults={"data": {"ticker": "ETH-USD", "name": "Ethereum USD", "current_price": 3200.0}},
        )
        eth = self.client.post(
            reverse("asset-create"),
            {"ticker": "ETH-USD", "asset_type": "crypto", "quantity": "1.5", "purchase_price": "3000"},
            format="json",
        )
        self.assertEqual(eth.status_code, status.HTTP_201_CREATED)
        self.assertEqual(eth.data["tradingview_symbol"], "COINBASE:ETHUSD")
        self.assertEqual(to_tradingview_symbol("AAPL", "stock", "NMS"), "NASDAQ:AAPL")

    def test_dashboard_uses_cache_and_flags_stale_quotes(self):
        self.assertEqual(
            self.client.get(reverse("dashboard")).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        user_a = User.objects.create_user(username="alice", password="password123")
        UserProfile.objects.create(user=user_a, risk_profile="moderate", onboarding_completed=True)
        user_b = User.objects.create_user(username="bob", password="password123")
        UserProfile.objects.create(user=user_b, risk_profile="conservative", onboarding_completed=True)

        PortfolioAsset.objects.create(
            user=user_a,
            ticker="AAPL",
            name="Apple Inc.",
            asset_type=PortfolioAsset.AssetType.STOCK,
            quantity=Decimal("2"),
            purchase_price=Decimal("150.00"),
        )
        PortfolioAsset.objects.create(
            user=user_b,
            ticker="BTC-USD",
            name="Bitcoin",
            asset_type=PortfolioAsset.AssetType.CRYPTO,
            quantity=Decimal("1"),
            purchase_price=Decimal("40000.00"),
        )

        token_a = Token.objects.create(user=user_a)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token_a.key}")

        # Without cached quote: explicitly flags quote_stale=True instead of silent 0 P&L
        stale_res = self.client.get(reverse("dashboard"))
        self.assertEqual(stale_res.status_code, status.HTTP_200_OK)
        self.assertTrue(stale_res.data["has_stale_quotes"])
        self.assertTrue(stale_res.data["assets"][0]["quote_stale"])

        # With fresh cached quote: returns updated valuation with quote_stale=False
        MarketQuoteCache.objects.create(
            ticker="AAPL",
            data={
                "ticker": "AAPL",
                "current_price": 200.0,
                "currency": "USD",
                "fetched_at": timezone.now().isoformat(),
            },
        )
        res = self.client.get(reverse("dashboard"))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data["has_stale_quotes"])
        self.assertEqual(res.data["summary"]["total_invested"], "300.00")
        self.assertEqual(res.data["summary"]["total_value"], "400.00")
        self.assertEqual(res.data["summary"]["profit_loss"], "100.00")
        self.assertEqual(len(res.data["assets"]), 1)

    def test_asset_detail_by_slug_tracks_operations_and_isolates_user(self):
        user_a = User.objects.create_user(username="lena", password="password123")
        user_b = User.objects.create_user(username="rui", password="password123")
        MarketQuoteCache.objects.create(
            ticker="BTC-USD",
            data={
                "ticker": "BTC-USD",
                "current_price": 60000.0,
                "currency": "USD",
                "fetched_at": timezone.now().isoformat(),
            },
        )
        asset_b = PortfolioAsset.objects.create(
            user=user_b,
            ticker="BTC-USD",
            name="Bitcoin",
            asset_type=PortfolioAsset.AssetType.CRYPTO,
        )
        AssetOperation.objects.create(
            asset=asset_b,
            operation_type=AssetOperation.OperationType.BUY,
            quantity=Decimal("0.5"),
            unit_price=Decimal("40000.00"),
            executed_at=date(2026, 1, 10),
        )
        AssetOperation.objects.create(
            asset=asset_b,
            operation_type=AssetOperation.OperationType.BUY,
            quantity=Decimal("0.5"),
            unit_price=Decimal("50000.00"),
            executed_at=date(2026, 2, 15),
        )
        asset_b.recalculate_from_operations()

        token_b = Token.objects.create(user=user_b)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token_b.key}")
        res_b = self.client.get(reverse("asset-detail", kwargs={"slug": asset_b.slug}))
        self.assertEqual(res_b.status_code, status.HTTP_200_OK)
        self.assertEqual(res_b.data["tradingview_symbol"], "COINBASE:BTCUSD")
        self.assertEqual(res_b.data["quantity"], "1")
        self.assertEqual(res_b.data["invested_value"], "45000.00")
        self.assertEqual(res_b.data["profit_loss"], "15000.00")
        self.assertFalse(res_b.data["quote_stale"])
        self.assertEqual(len(res_b.data["purchases"]), 2)
        self.assertEqual(res_b.data["purchases"][0]["executed_at"], "2026-02-15")

        # Partial sell keeps persisted weighted average buy price
        sell = self.client.post(
            reverse("asset-create"),
            {
                "ticker": "BTC-USD",
                "asset_type": "crypto",
                "operation_type": "sell",
                "quantity": "0.25",
                "purchase_price": "60000.00",
                "executed_at": "2026-03-01",
            },
            format="json",
        )
        self.assertEqual(sell.status_code, status.HTTP_201_CREATED)
        asset_b.refresh_from_db()
        self.assertEqual(asset_b.quantity, Decimal("0.75000000"))
        self.assertEqual(asset_b.purchase_price, Decimal("45000.00000000"))

        token_a = Token.objects.create(user=user_a)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token_a.key}")
        self.assertEqual(
            self.client.get(reverse("asset-detail", kwargs={"slug": asset_b.slug})).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    @patch("core.market.yf.Ticker")
    def test_stock_history_is_shared_and_fetched_once_per_day(self, mock_yf_ticker):
        df = pd.DataFrame(
            {
                "Open": [180.0, 182.0],
                "High": [185.0, 186.0],
                "Low": [179.0, 181.0],
                "Close": [184.5, 185.75],
                "Volume": [1000000, 1200000],
            },
            index=pd.to_datetime([date(2026, 12, 11), date(2026, 12, 12)]),
        )
        ticker_instance = MagicMock()
        ticker_instance.history.return_value = df
        mock_yf_ticker.return_value = ticker_instance

        u1 = User.objects.create_user(username="u1", password="password123")
        u2 = User.objects.create_user(username="u2", password="password123")
        PortfolioAsset.objects.create(
            user=u1, ticker="AAPL", name="Apple", asset_type="stock",
            quantity=Decimal("1"), purchase_price=Decimal("180.00"),
        )
        PortfolioAsset.objects.create(
            user=u2, ticker="AAPL", name="Apple", asset_type="stock",
            quantity=Decimal("3"), purchase_price=Decimal("182.00"),
        )
        PortfolioAsset.objects.create(
            user=u1, ticker="BTC-USD", name="Bitcoin", asset_type="crypto",
            quantity=Decimal("0.1"), purchase_price=Decimal("50000.00"),
        )

        result_first = sync_all_stocks_history()
        self.assertEqual(result_first["synced"], ["AAPL"])
        self.assertEqual(mock_yf_ticker.call_count, 1)
        self.assertEqual(StockDailyHistory.objects.filter(ticker="AAPL").count(), 2)
        self.assertFalse(StockDailyHistory.objects.filter(ticker="BTC-USD").exists())
        self.assertFalse(sync_stock_history("AAPL"))
        self.assertEqual(mock_yf_ticker.call_count, 1)


class MonteCarloOptimizationTests(APITestCase):
    def _seed_stock_history(self):
        dates = pd.bdate_range(start="2026-01-02", periods=60)
        rng = np.random.default_rng(7)
        profiles = {
            "PG": (0.0004, 0.005, 150.0),
            "AAPL": (0.0010, 0.015, 180.0),
            "NVDA": (0.0022, 0.032, 120.0),
        }
        rows = []
        for ticker, (mu, sigma, start_price) in profiles.items():
            price = start_price
            for d in dates:
                price = max(1.0, price * (1.0 + rng.normal(mu, sigma)))
                rows.append(
                    StockDailyHistory(
                        ticker=ticker,
                        date=d.date(),
                        open_price=Decimal(f"{price:.4f}"),
                        high_price=Decimal(f"{price:.4f}"),
                        low_price=Decimal(f"{price:.4f}"),
                        close_price=Decimal(f"{price:.4f}"),
                        volume=100000,
                    )
                )
        StockDailyHistory.objects.bulk_create(rows)

    def test_monte_carlo_aligns_with_risk_profile_and_simulates_t_student(self):
        self._seed_stock_history()
        cons = run_monte_carlo_optimization(
            ["PG", "AAPL", "NVDA"], risk_profile="conservative", sync_missing=False
        )
        mod = run_monte_carlo_optimization(
            ["PG", "AAPL", "NVDA"], risk_profile="moderate", sync_missing=False
        )
        agg = run_monte_carlo_optimization(
            ["PG", "AAPL", "NVDA"], risk_profile="aggressive", sync_missing=False
        )

        self.assertLessEqual(cons["recommended"]["volatility_pct"], mod["recommended"]["volatility_pct"])
        self.assertGreaterEqual(agg["recommended"]["expected_return_pct"], cons["recommended"]["expected_return_pct"])
        self.assertAlmostEqual(
            sum(a["suggested_weight_pct"] for a in mod["recommended"]["allocations"]),
            100.0,
            delta=0.2,
        )
        sim = mod["simulation"]
        self.assertLessEqual(sim["p10"], sim["p50"])
        self.assertLessEqual(sim["p50"], sim["p90"])

    @patch("core.optimization.sync_stock_history")
    def test_portfolio_optimize_endpoint_availability_and_risk_profile(self, _mock_sync):
        self._seed_stock_history()
        user = User.objects.create_user(username="mc_user", password="password123")
        UserProfile.objects.create(user=user, risk_profile="conservative", onboarding_completed=True)
        PortfolioAsset.objects.create(
            user=user, ticker="PG", name="PG", asset_type="stock",
            quantity=Decimal("5"), purchase_price=Decimal("100.00"),
        )
        PortfolioAsset.objects.create(
            user=user, ticker="BTC-USD", name="Bitcoin", asset_type="crypto",
            quantity=Decimal("1"), purchase_price=Decimal("50000.00"),
        )

        token = Token.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

        unavailable = self.client.get(reverse("portfolio-optimize"))
        self.assertEqual(unavailable.status_code, status.HTTP_200_OK)
        self.assertFalse(unavailable.data["available"])

        for ticker in ("AAPL", "NVDA"):
            PortfolioAsset.objects.create(
                user=user, ticker=ticker, name=ticker, asset_type="stock",
                quantity=Decimal("5"), purchase_price=Decimal("100.00"),
            )

        res = self.client.get(reverse("portfolio-optimize"))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data["available"])
        self.assertEqual(res.data["risk_profile"], "conservative")
        self.assertEqual(len(res.data["recommended"]["allocations"]), 3)
