from decimal import Decimal

from django.contrib.auth.models import User
from django.urls import reverse
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from .models import Transaction


class AuthAPITests(APITestCase):
    def test_register_creates_user_and_returns_token(self):
        response = self.client.post(
            reverse("auth-register"),
            {"username": "andre", "email": "andre@example.com", "password": "secret123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn("token", response.data)
        self.assertEqual(response.data["user"]["username"], "andre")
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


class DashboardAPITests(APITestCase):
    def test_dashboard_requires_authentication(self):
        response = self.client.get(reverse("dashboard"))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_dashboard_returns_only_authenticated_users_data(self):
        user_a = User.objects.create_user(username="alice", password="password123")
        user_b = User.objects.create_user(username="bob", password="password123")

        Transaction.objects.create(
            user=user_a,
            title="Salário",
            category="Trabalho",
            entry_type=Transaction.EntryType.INCOME,
            amount=Decimal("2000.00"),
        )
        Transaction.objects.create(
            user=user_a,
            title="ETF S&P 500",
            category="Bolsa",
            entry_type=Transaction.EntryType.INVESTMENT,
            amount=Decimal("500.00"),
        )
        Transaction.objects.create(
            user=user_b,
            title="Segredo do Bob",
            category="Outros",
            entry_type=Transaction.EntryType.INCOME,
            amount=Decimal("9999.00"),
        )

        token_a = Token.objects.create(user=user_a)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token_a.key}")

        response = self.client.get(reverse("dashboard"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["user"]["username"], "alice")
        self.assertEqual(response.data["summary"]["income"], "2000.00")
        self.assertEqual(response.data["summary"]["investments"], "500.00")
        self.assertEqual(response.data["summary"]["balance"], "1500.00")
        titles = [item["title"] for item in response.data["recent_transactions"]]
        self.assertEqual(len(titles), 2)
        self.assertNotIn("Segredo do Bob", titles)
