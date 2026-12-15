from datetime import date
from decimal import Decimal
from unittest.mock import MagicMock, patch

import numpy as np
import pandas as pd
from django.contrib.auth.models import User
from django.urls import reverse
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from .market import sync_all_stocks_history, sync_stock_history
from .models import PortfolioAsset, StockDailyHistory, UserProfile, to_tradingview_symbol
from .optimization import run_monte_carlo_optimization


class AuthAPITests(APITestCase):
    def test_register_creates_user_with_incomplete_onboarding(self):
        response = self.client.post(
            reverse("auth-register"),
            {"username": "andre", "email": "andre@example.com", "password": "secret123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("token", response.data)
        self.assertEqual(response.data["user"]["username"], "andre")
        self.assertFalse(response.data["user"]["onboarding_completed"])
        self.assertTrue(User.objects.filter(username="andre").exists())

    def test_login_with_valid_and_invalid_credentials(self):
        User.objects.create_user(username="maria", password="password123")

        bad = self.client.post(
            reverse("auth-login"),
            {"username": "maria", "password": "wrong"},
            format="json",
        )
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

        ok = self.client.post(
            reverse("auth-login"),
            {"username": "maria", "password": "password123"},
            format="json",
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.assertIn("token", ok.data)

    def test_me_and_logout_require_token(self):
        reg = self.client.post(
            reverse("auth-register"),
            {"username": "joao", "password": "password123"},
            format="json",
        )
        token = reg.data["token"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        me = self.client.get(reverse("auth-me"))
        self.assertEqual(me.status_code, status.HTTP_200_OK)
        self.assertEqual(me.data["username"], "joao")

        logout = self.client.post(reverse("auth-logout"))
        self.assertEqual(logout.status_code, status.HTTP_200_OK)

        me_after = self.client.get(reverse("auth-me"))
        self.assertEqual(me_after.status_code, status.HTTP_401_UNAUTHORIZED)


class OnboardingAndDashboardTests(APITestCase):
    def test_onboarding_runs_only_once_and_saves_assets(self):
        reg = self.client.post(
            reverse("auth-register"),
            {"username": "sofia", "password": "password123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {reg.data['token']}")

        payload = {
            "risk_profile": "aggressive",
            "assets": [
                {
                    "ticker": "AAPL",
                    "name": "Apple Inc.",
                    "asset_type": "stock",
                    "quantity": "10",
                    "purchase_price": "150.00",
                    "purchase_date": "2026-01-10",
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

    @patch("core.views.fetch_ticker_info")
    def test_market_quote_endpoint_uses_yfinance_service(self, mock_fetch):
        mock_fetch.return_value = {
            "ticker": "AAPL",
            "name": "Apple Inc.",
            "current_price": 190.0,
            "currency": "USD",
        }
        user = User.objects.create_user(username="carlos", password="password123")
        token = Token.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

        res = self.client.get(reverse("market-quote"), {"ticker": "AAPL"})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["ticker"], "AAPL")
        self.assertEqual(res.data["current_price"], 190.0)

    @patch("core.views.fetch_ticker_info")
    def test_dashboard_requires_auth_and_isolates_user_assets(self, mock_fetch):
        mock_fetch.side_effect = lambda symbol: {
            "AAPL": {"ticker": "AAPL", "current_price": 200.0, "currency": "USD"},
            "BTC-USD": {"ticker": "BTC-USD", "current_price": 50000.0, "currency": "USD"},
        }.get(symbol)

        unauth = self.client.get(reverse("dashboard"))
        self.assertEqual(unauth.status_code, status.HTTP_401_UNAUTHORIZED)

        user_a = User.objects.create_user(username="alice", password="password123")
        UserProfile.objects.create(
            user=user_a, risk_profile="moderate", onboarding_completed=True
        )
        user_b = User.objects.create_user(username="bob", password="password123")
        UserProfile.objects.create(
            user=user_b, risk_profile="conservative", onboarding_completed=True
        )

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

        res = self.client.get(reverse("dashboard"))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["summary"]["total_invested"], "300.00")
        self.assertEqual(res.data["summary"]["total_value"], "400.00")
        self.assertEqual(res.data["summary"]["profit_loss"], "100.00")
        self.assertEqual(len(res.data["assets"]), 1)
        self.assertEqual(res.data["assets"][0]["ticker"], "AAPL")
        self.assertEqual(res.data["assets"][0]["slug"], "aapl")

    @patch("core.views.fetch_ticker_info")
    def test_asset_detail_by_slug_aggregates_purchases_and_isolates_user(self, mock_fetch):
        mock_fetch.return_value = {
            "ticker": "BTC-USD",
            "name": "Bitcoin USD",
            "current_price": 60000.0,
            "currency": "USD",
            "sector": "CRYPTOCURRENCY",
        }
        user_a = User.objects.create_user(username="lena", password="password123")
        user_b = User.objects.create_user(username="rui", password="password123")
        asset_b = PortfolioAsset.objects.create(
            user=user_b,
            ticker="BTC-USD",
            name="Bitcoin",
            asset_type=PortfolioAsset.AssetType.CRYPTO,
            quantity=Decimal("0.5"),
            purchase_price=Decimal("40000.00"),
            market_snapshot={"current_price": 55000.0, "currency": "USD"},
        )
        PortfolioAsset.objects.create(
            user=user_b,
            ticker="BTC-USD",
            name="Bitcoin",
            asset_type=PortfolioAsset.AssetType.CRYPTO,
            quantity=Decimal("0.5"),
            purchase_price=Decimal("50000.00"),
        )

        token_b = Token.objects.create(user=user_b)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token_b.key}")
        res_b = self.client.get(reverse("asset-detail", kwargs={"slug": asset_b.slug}))
        self.assertEqual(res_b.status_code, status.HTTP_200_OK)
        self.assertEqual(res_b.data["tradingview_symbol"], "COINBASE:BTCUSD")
        self.assertEqual(res_b.data["quantity"], "1")
        self.assertEqual(res_b.data["invested_value"], "45000.00")
        self.assertEqual(res_b.data["current_value"], "60000.00")
        self.assertEqual(res_b.data["profit_loss"], "15000.00")
        self.assertEqual(len(res_b.data["purchases"]), 2)
        self.assertEqual(res_b.data["purchases"][0]["purchase_price"], "40000.0000")
        self.assertEqual(res_b.data["purchases"][1]["purchase_price"], "50000.0000")
        self.assertIsNone(res_b.data["last_synced_date"])

        token_a = Token.objects.create(user=user_a)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token_a.key}")
        res_a = self.client.get(reverse("asset-detail", kwargs={"slug": asset_b.slug}))
        self.assertEqual(res_a.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(StockDailyHistory.objects.count(), 0)


class SharedStockHistoryTests(APITestCase):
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
            user=u1,
            ticker="AAPL",
            name="Apple",
            asset_type=PortfolioAsset.AssetType.STOCK,
            quantity=Decimal("1"),
            purchase_price=Decimal("180.00"),
        )
        PortfolioAsset.objects.create(
            user=u2,
            ticker="AAPL",
            name="Apple",
            asset_type=PortfolioAsset.AssetType.STOCK,
            quantity=Decimal("3"),
            purchase_price=Decimal("182.00"),
        )
        PortfolioAsset.objects.create(
            user=u1,
            ticker="BTC-USD",
            name="Bitcoin",
            asset_type=PortfolioAsset.AssetType.CRYPTO,
            quantity=Decimal("0.1"),
            purchase_price=Decimal("50000.00"),
        )

        result_first = sync_all_stocks_history()
        self.assertEqual(result_first["synced"], ["AAPL"])
        self.assertEqual(mock_yf_ticker.call_count, 1)
        self.assertEqual(StockDailyHistory.objects.filter(ticker="AAPL").count(), 2)
        self.assertFalse(StockDailyHistory.objects.filter(ticker="BTC-USD").exists())

        # Second call on the same day uses cached DB rows without calling yfinance
        self.assertFalse(sync_stock_history("AAPL"))
        self.assertEqual(mock_yf_ticker.call_count, 1)

    @patch("core.views.fetch_ticker_info")
    def test_create_asset_endpoint_persists_tradingview_symbol(self, mock_fetch):
        mock_fetch.return_value = {
            "ticker": "ETH-USD",
            "name": "Ethereum USD",
            "current_price": 3200.0,
            "currency": "USD",
        }
        user = User.objects.create_user(username="diogo", password="password123")
        token = Token.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

        res = self.client.post(
            reverse("asset-create"),
            {
                "ticker": "ETH-USD",
                "asset_type": "crypto",
                "quantity": "1.5",
                "purchase_price": "3000.00",
                "notes": "Compra via dashboard",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data["tradingview_symbol"], "COINBASE:ETHUSD")
        self.assertEqual(res.data["name"], "Ethereum USD")


class MonteCarloOptimizationTests(APITestCase):
    def _seed_stock_history(self):
        dates = pd.bdate_range(start="2026-01-02", periods=60)
        rng = np.random.default_rng(7)
        # 3 stocks with distinct volatility/return profiles
        profiles = {
            "PG": (0.0004, 0.005, 150.0),
            "AAPL": (0.0010, 0.015, 180.0),
            "NVDA": (0.0022, 0.032, 120.0),
        }
        rows = []
        for ticker, (mu, sigma, start_price) in profiles.items():
            price = start_price
            for d in dates:
                ret = rng.normal(mu, sigma)
                price = max(1.0, price * (1.0 + ret))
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

        self.assertIsNotNone(cons)
        self.assertLessEqual(
            cons["recommended"]["volatility_pct"],
            mod["recommended"]["volatility_pct"],
        )
        self.assertGreaterEqual(
            agg["recommended"]["expected_return_pct"],
            cons["recommended"]["expected_return_pct"],
        )
        total_weight = sum(
            a["suggested_weight_pct"] for a in mod["recommended"]["allocations"]
        )
        self.assertAlmostEqual(total_weight, 100.0, delta=0.2)
        sim = mod["simulation"]
        self.assertLessEqual(sim["p10"], sim["p50"])
        self.assertLessEqual(sim["p50"], sim["p90"])

    @patch("core.optimization.sync_stock_history")
    def test_portfolio_optimize_endpoint_uses_user_risk_profile(self, _mock_sync):
        self._seed_stock_history()
        user = User.objects.create_user(username="mc_user", password="password123")
        UserProfile.objects.create(
            user=user, risk_profile="conservative", onboarding_completed=True
        )
        for ticker in ("PG", "AAPL", "NVDA"):
            PortfolioAsset.objects.create(
                user=user,
                ticker=ticker,
                name=ticker,
                asset_type=PortfolioAsset.AssetType.STOCK,
                quantity=Decimal("5"),
                purchase_price=Decimal("100.00"),
            )
        token = Token.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

        res = self.client.get(reverse("portfolio-optimize"))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data["available"])
        self.assertEqual(res.data["risk_profile"], "conservative")
        self.assertEqual(res.data["source"], "portfolio")
        self.assertEqual(len(res.data["recommended"]["allocations"]), 3)

    def test_portfolio_optimize_unavailable_with_less_than_two_stocks(self):
        user = User.objects.create_user(username="one_stock", password="password123")
        UserProfile.objects.create(
            user=user, risk_profile="moderate", onboarding_completed=True
        )
        PortfolioAsset.objects.create(
            user=user,
            ticker="AAPL",
            name="Apple",
            asset_type=PortfolioAsset.AssetType.STOCK,
            quantity=Decimal("2"),
            purchase_price=Decimal("150.00"),
        )
        PortfolioAsset.objects.create(
            user=user,
            ticker="BTC-USD",
            name="Bitcoin",
            asset_type=PortfolioAsset.AssetType.CRYPTO,
            quantity=Decimal("1"),
            purchase_price=Decimal("50000.00"),
        )
        token = Token.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

        res = self.client.get(reverse("portfolio-optimize"))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data["available"])
        self.assertEqual(res.data["user_stock_count"], 1)

    def test_tradingview_symbol_maps_share_class_hyphens_to_dots(self):
        self.assertEqual(
            to_tradingview_symbol("BRK-A", asset_type="stock", exchange="NYQ"),
            "NYSE:BRK.A",
        )
        self.assertEqual(
            to_tradingview_symbol("BTC-USD", asset_type="crypto"),
            "COINBASE:BTCUSD",
        )
