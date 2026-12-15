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
from rest_framework.test import APIClient, APITestCase

from .market import sync_all_stocks_history, sync_stock_history
from .models import (
    AssetOperation,
    AuthToken,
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

    def test_auth_flow_httponly_cookie_logout_patch_password_and_throttling(self):
        # Weak password rejected by AUTH_PASSWORD_VALIDATORS
        weak = self.client.post(
            reverse("auth-register"),
            {"username": "andre", "email": "andre@example.com", "password": "123456"},
            format="json",
        )
        self.assertEqual(weak.status_code, status.HTTP_400_BAD_REQUEST)

        reg = self.client.post(
            reverse("auth-register"),
            {"username": "andre", "email": "andre@example.com", "password": "Str0ng!Password9"},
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

        # Two logins create two independent device tokens
        login1 = self.client.post(
            reverse("auth-login"),
            {"username": "andre", "password": "Str0ng!Password9"},
            format="json",
        )
        self.assertEqual(login1.status_code, status.HTTP_200_OK)
        self.assertIn("auth_token", login1.cookies)
        self.assertTrue(login1.cookies["auth_token"]["httponly"])
        self.assertIn("csrftoken", login1.cookies)

        client2 = APIClient()
        login2 = client2.post(
            reverse("auth-login"),
            {"username": "andre", "password": "Str0ng!Password9"},
            format="json",
        )
        self.assertEqual(login2.status_code, status.HTTP_200_OK)
        self.assertEqual(AuthToken.objects.filter(user__username="andre").count(), 2)

        # PATCH /auth/me/ validates email and updates risk_profile
        self.assertEqual(
            self.client.patch(reverse("auth-me"), {"email": "nao-e-um-email"}, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        good_patch = self.client.patch(
            reverse("auth-me"), {"risk_profile": "aggressive"}, format="json"
        )
        self.assertEqual(good_patch.status_code, status.HTTP_200_OK)
        self.assertEqual(good_patch.data["risk_profile"], "aggressive")

        # Logout invalidates only current device token and clears cookie
        logout_res = self.client.post(reverse("auth-logout"))
        self.assertEqual(logout_res.status_code, status.HTTP_200_OK)
        self.assertEqual(logout_res.cookies["auth_token"].value, "")
        self.assertEqual(AuthToken.objects.filter(user__username="andre").count(), 1)
        self.assertEqual(client2.get(reverse("auth-me")).status_code, status.HTTP_200_OK)

        # Expired token is rejected and deleted
        token2 = AuthToken.objects.get(user__username="andre")
        AuthToken.objects.filter(pk=token2.pk).update(
            created=timezone.now() - timedelta(hours=25)
        )
        self.assertEqual(
            client2.get(reverse("auth-me")).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertFalse(AuthToken.objects.filter(pk=token2.pk).exists())

        # Register rate limit (5/min) triggers 429
        self.client.cookies.clear()
        for idx in range(5):
            self.client.post(
                reverse("auth-register"),
                {"username": f"spam_{idx}", "password": "Str0ng!Password9"},
                format="json",
            )
        throttled = self.client.post(
            reverse("auth-register"),
            {"username": "spam_final", "password": "Str0ng!Password9"},
            format="json",
        )
        self.assertEqual(throttled.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

    def test_csrf_enforced_on_cookie_authenticated_post(self):
        user = User.objects.create_user(username="csrf_u", password="Str0ng!Password9")
        csrf_client = APIClient(enforce_csrf_checks=True)
        login_res = csrf_client.post(
            reverse("auth-login"),
            {"username": "csrf_u", "password": "Str0ng!Password9"},
            format="json",
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)

        # POST without X-CSRFToken header is rejected with 403
        blocked = csrf_client.post(reverse("auth-logout"))
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)

        # POST with valid X-CSRFToken header succeeds
        csrf_token = csrf_client.cookies["csrftoken"].value
        allowed = csrf_client.post(reverse("auth-logout"), HTTP_X_CSRFTOKEN=csrf_token)
        self.assertEqual(allowed.status_code, status.HTTP_200_OK)

    def test_onboarding_runs_once_and_rejects_sells(self):
        self.client.post(
            reverse("auth-register"),
            {"username": "sofia", "password": "Str0ng!Password9"},
            format="json",
        )
        self.client.post(
            reverse("auth-login"),
            {"username": "sofia", "password": "Str0ng!Password9"},
            format="json",
        )

        sell_payload = {
            "risk_profile": "moderate",
            "assets": [
                {
                    "ticker": "AAPL",
                    "asset_type": "stock",
                    "operation_type": "sell",
                    "quantity": "5",
                    "purchase_price": "150.00",
                }
            ],
        }
        self.assertEqual(
            self.client.post(reverse("onboarding-complete"), sell_payload, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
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
        self.assertEqual(PortfolioAsset.objects.filter(user__username="sofia").count(), 1)

        second = self.client.post(reverse("onboarding-complete"), payload, format="json")
        self.assertEqual(second.status_code, status.HTTP_400_BAD_REQUEST)


class PortfolioAndMarketTests(APITestCase):
    def tearDown(self):
        cache.clear()
        super().tearDown()

    @patch("core.views.fetch_ticker_info")
    def test_create_asset_quote_validation_and_refresh_endpoint(self, mock_fetch):
        def fake_fetch(symbol, force=False):
            data = {
                "BRK-A": {
                    "ticker": "BRK-A",
                    "name": "Berkshire Hathaway",
                    "current_price": 650000.0,
                    "currency": "USD",
                    "exchange": "NYQ",
                    "fetched_at": timezone.now().isoformat(),
                },
                "ETH-USD": {
                    "ticker": "ETH-USD",
                    "name": "Ethereum USD",
                    "current_price": 3200.0,
                    "currency": "USD",
                    "fetched_at": timezone.now().isoformat(),
                },
            }.get(symbol)
            if data:
                MarketQuoteCache.objects.update_or_create(ticker=symbol, defaults={"data": data})
            return data

        mock_fetch.side_effect = fake_fetch

        user = User.objects.create_user(username="diogo", password="Str0ng!Password9")
        token = AuthToken.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

        quote = self.client.get(reverse("market-quote"), {"ticker": "BRK-A"})
        self.assertEqual(quote.status_code, status.HTTP_200_OK)
        self.assertEqual(quote.data["current_price"], 650000.0)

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

        brk = self.client.post(
            reverse("asset-create"),
            {"ticker": "BRK-A", "asset_type": "stock", "quantity": "1", "purchase_price": "600000"},
            format="json",
        )
        self.assertEqual(brk.status_code, status.HTTP_201_CREATED)
        self.assertEqual(brk.data["tradingview_symbol"], "NYSE:BRK.A")

        # Type mismatch on existing position rejected
        self.assertEqual(
            self.client.post(
                reverse("asset-create"),
                {"ticker": "BRK-A", "asset_type": "crypto", "quantity": "1", "purchase_price": "600000"},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Create an inactive (quantity=0) position that refresh must ignore
        PortfolioAsset.objects.create(
            user=user,
            ticker="SOLD",
            name="Sold Stock",
            asset_type="stock",
            quantity=Decimal("0"),
            purchase_price=Decimal("100"),
        )

        # Partial yfinance failure: BRK-A succeeds, ETH-USD fails
        self.client.post(
            reverse("asset-create"),
            {"ticker": "ETH-USD", "asset_type": "crypto", "quantity": "1", "purchase_price": "3000"},
            format="json",
        )
        mock_fetch.side_effect = lambda symbol, force=False, include_fundamentals=True: (
            {"ticker": "BRK-A", "current_price": 650000.0, "fetched_at": timezone.now().isoformat()}
            if symbol == "BRK-A"
            else None
        )
        with patch("core.views.sync_stock_history") as mock_sync:
            refresh_res = self.client.post(reverse("market-refresh"))
            self.assertEqual(refresh_res.status_code, status.HTTP_200_OK)
            self.assertEqual(refresh_res.data["refreshed"], ["BRK-A"])
            self.assertEqual(refresh_res.data["failed"], ["ETH-USD"])
            mock_sync.assert_called_once_with("BRK-A")

        symbols_res = self.client.get(reverse("portfolio-symbols"))
        self.assertEqual(symbols_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(symbols_res.data["symbols"]), 2)

        self.assertEqual(to_tradingview_symbol("AAPL", "stock", "NMS"), "NASDAQ:AAPL")

    def test_dashboard_uses_cache_and_flags_stale_quotes(self):
        self.assertEqual(
            self.client.get(reverse("dashboard")).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        user_a = User.objects.create_user(username="alice", password="Str0ng!Password9")
        UserProfile.objects.create(user=user_a, risk_profile="moderate", onboarding_completed=True)
        user_b = User.objects.create_user(username="bob", password="Str0ng!Password9")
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

        token_a = AuthToken.objects.create(user=user_a)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token_a.key}")

        stale_res = self.client.get(reverse("dashboard"))
        self.assertEqual(stale_res.status_code, status.HTTP_200_OK)
        self.assertTrue(stale_res.data["has_stale_quotes"])
        self.assertTrue(stale_res.data["assets"][0]["quote_stale"])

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

    def test_asset_detail_operations_and_retroactive_sell_validation(self):
        user_a = User.objects.create_user(username="lena", password="Str0ng!Password9")
        user_b = User.objects.create_user(username="rui", password="Str0ng!Password9")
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
            executed_at=date(2026, 2, 1),
        )
        AssetOperation.objects.create(
            asset=asset_b,
            operation_type=AssetOperation.OperationType.BUY,
            quantity=Decimal("0.5"),
            unit_price=Decimal("50000.00"),
            executed_at=date(2026, 3, 1),
        )
        asset_b.recalculate_from_operations()

        token_b = AuthToken.objects.create(user=user_b)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token_b.key}")

        # Retroactive sell before first buy (2026-01-01) must fail and roll back
        retro_sell = self.client.post(
            reverse("asset-create"),
            {
                "ticker": "BTC-USD",
                "asset_type": "crypto",
                "operation_type": "sell",
                "quantity": "0.25",
                "purchase_price": "60000.00",
                "executed_at": "2026-01-01",
            },
            format="json",
        )
        self.assertEqual(retro_sell.status_code, status.HTTP_400_BAD_REQUEST)
        asset_b.refresh_from_db()
        self.assertEqual(asset_b.quantity, Decimal("1.00000000"))
        self.assertEqual(asset_b.operations.count(), 2)

        # Valid sell on 2026-03-10 succeeds; sell operation returns profit_loss=None
        sell = self.client.post(
            reverse("asset-create"),
            {
                "ticker": "BTC-USD",
                "asset_type": "crypto",
                "operation_type": "sell",
                "quantity": "0.25",
                "purchase_price": "60000.00",
                "executed_at": "2026-03-10",
            },
            format="json",
        )
        self.assertEqual(sell.status_code, status.HTTP_201_CREATED)
        res_b = self.client.get(reverse("asset-detail", kwargs={"slug": asset_b.slug}))
        self.assertEqual(res_b.data["quantity"], "0.75")
        self.assertIsNone(res_b.data["purchases"][0]["profit_loss"])

        # Edit and delete operations recalculate position cleanly
        buy_op = asset_b.operations.filter(operation_type="buy").order_by("id").first()
        edit_res = self.client.patch(
            reverse("operation-detail", kwargs={"op_id": buy_op.id}),
            {"quantity": "1.0"},
            format="json",
        )
        self.assertEqual(edit_res.status_code, status.HTTP_200_OK)
        self.assertEqual(edit_res.data["quantity"], "1.25")

        sell_op = asset_b.operations.filter(operation_type="sell").first()
        del_res = self.client.delete(reverse("operation-detail", kwargs={"op_id": sell_op.id}))
        self.assertEqual(del_res.status_code, status.HTTP_200_OK)
        self.assertEqual(del_res.data["quantity"], "1.5")

        token_a = AuthToken.objects.create(user=user_a)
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

        u1 = User.objects.create_user(username="u1", password="Str0ng!Password9")
        u2 = User.objects.create_user(username="u2", password="Str0ng!Password9")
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
    def tearDown(self):
        cache.clear()
        super().tearDown()

    def _seed_stock_history(self, nvda_days=60):
        dates = pd.bdate_range(start="2026-01-02", periods=60)
        rng = np.random.default_rng(7)
        profiles = {
            "PG": (0.0004, 0.005, 150.0, 60),
            "AAPL": (0.0010, 0.015, 180.0, 60),
            "NVDA": (0.0022, 0.032, 120.0, nvda_days),
        }
        rows = []
        for ticker, (mu, sigma, start_price, n_days) in profiles.items():
            price = start_price
            for d in dates[-n_days:]:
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

    def test_monte_carlo_dirichlet_log_returns_and_truncation_reporting(self):
        self._seed_stock_history(nvda_days=30)
        cons = run_monte_carlo_optimization(["PG", "AAPL", "NVDA"], risk_profile="conservative")
        mod = run_monte_carlo_optimization(["PG", "AAPL", "NVDA"], risk_profile="moderate")
        agg = run_monte_carlo_optimization(["PG", "AAPL", "NVDA"], risk_profile="aggressive")

        self.assertEqual(mod["history_truncated_by"], "NVDA")
        # Pairwise returns preserve full 60-day history of older stocks (PG, AAPL)
        self.assertEqual(mod["history_start_date"], "2026-01-02")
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

    def test_portfolio_optimize_excludes_zero_quantity_positions(self):
        self._seed_stock_history()
        user = User.objects.create_user(username="mc_user", password="Str0ng!Password9")
        UserProfile.objects.create(user=user, risk_profile="conservative", onboarding_completed=True)

        # 1 active stock + 1 sold (quantity=0) stock + 1 crypto => unavailable
        PortfolioAsset.objects.create(
            user=user, ticker="PG", name="PG", asset_type="stock",
            quantity=Decimal("5"), purchase_price=Decimal("100.00"),
        )
        PortfolioAsset.objects.create(
            user=user, ticker="AAPL", name="AAPL", asset_type="stock",
            quantity=Decimal("0"), purchase_price=Decimal("150.00"),
        )
        PortfolioAsset.objects.create(
            user=user, ticker="BTC-USD", name="Bitcoin", asset_type="crypto",
            quantity=Decimal("1"), purchase_price=Decimal("50000.00"),
        )

        token = AuthToken.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

        unavailable = self.client.get(reverse("portfolio-optimize"))
        self.assertEqual(unavailable.status_code, status.HTTP_200_OK)
        self.assertFalse(unavailable.data["available"])

        PortfolioAsset.objects.create(
            user=user, ticker="NVDA", name="NVDA", asset_type="stock",
            quantity=Decimal("5"), purchase_price=Decimal("100.00"),
        )
        res = self.client.get(reverse("portfolio-optimize"))
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertTrue(res.data["available"])
        self.assertEqual(res.data["risk_profile"], "conservative")
        self.assertEqual(len(res.data["recommended"]["allocations"]), 2)

        # Second call uses cached result without re-running Monte Carlo
        with patch("core.optimization.run_monte_carlo_optimization") as mock_mc:
            cached_res = self.client.get(reverse("portfolio-optimize"))
            self.assertEqual(cached_res.status_code, status.HTTP_200_OK)
            mock_mc.assert_not_called()
