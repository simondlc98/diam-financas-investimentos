from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth.models import User
from django.urls import reverse
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from .models import PortfolioAsset, UserProfile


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
    def test_asset_detail_by_slug_returns_saved_and_live_data_and_isolates_user(self, mock_fetch):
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
            market_snapshot={"current_price": 55000.0, "sector": "CRYPTOCURRENCY"},
        )

        token_b = Token.objects.create(user=user_b)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token_b.key}")
        res_b = self.client.get(reverse("asset-detail", kwargs={"slug": asset_b.slug}))
        self.assertEqual(res_b.status_code, status.HTTP_200_OK)
        self.assertEqual(res_b.data["tradingview_symbol"], "COINBASE:BTCUSD")
        self.assertEqual(res_b.data["saved_market_data"]["current_price"], 55000.0)
        self.assertEqual(res_b.data["live_market_data"]["current_price"], 60000.0)

        token_a = Token.objects.create(user=user_a)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token_a.key}")
        res_a = self.client.get(reverse("asset-detail", kwargs={"slug": asset_b.slug}))
        self.assertEqual(res_a.status_code, status.HTTP_404_NOT_FOUND)
