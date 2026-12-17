from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.cache import cache
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from core.models import FinancialTransaction, TransactionCategory


class FinancialTransactionAPITests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user(username="owner", password="Str0ng!Password9")
        self.other = User.objects.create_user(username="other", password="Str0ng!Password9")
        self.income = TransactionCategory.objects.filter(type="income").first()
        self.expense = TransactionCategory.objects.filter(type="expense").first()
        self.list_url = reverse("transaction-list")
        self.categories_url = reverse("transaction-category-list")
        self.payload = {"category": self.income.pk, "amount": "100.50", "date": "2026-03-10"}
        self.client = self.login(self.owner)

    def tearDown(self):
        cache.clear()
        super().tearDown()

    def login(self, user):
        client = APIClient(enforce_csrf_checks=True)
        response = client.post(reverse("auth-login"), {
            "username": user.username,
            "password": "Str0ng!Password9",
        }, format="json")
        self.assertEqual(response.status_code, 200)
        client.credentials(HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value)
        return client

    def create_transaction(self):
        response = self.client.post(self.list_url, self.payload, format="json")
        self.assertEqual(response.status_code, 201)
        return response.data

    def test_create_list_retrieve_update(self):
        self.payload["user"] = self.other.pk
        data = self.create_transaction()
        detail_url = reverse("transaction-detail", args=[data["id"]])
        transaction = FinancialTransaction.objects.get(pk=data["id"])
        self.assertEqual(transaction.user, self.owner)
        self.assertEqual(data["category"], self.income.pk)
        self.assertEqual(data["type"], "income")
        self.assertEqual(data["amount"], "100.50")
        self.assertEqual(data["description"], "")
        self.assertTrue(data["created_at"])
        self.assertEqual(self.client.get(self.list_url).data, [data])
        self.assertEqual(self.client.get(detail_url).data, data)

        updated = self.client.patch(detail_url, {"category": self.expense.pk}, format="json")
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.data["type"], "expense")
        self.assertEqual(updated.data["amount"], "100.50")

        payload = {"category": self.expense.pk, "amount": "20.00", "date": "2026-04-11", "description": "Compras"}
        updated = self.client.put(detail_url, payload, format="json")
        self.assertEqual(updated.status_code, 200)
        transaction.refresh_from_db()
        self.assertEqual(transaction.amount, Decimal("20.00"))
        self.assertEqual(transaction.description, "Compras")
        self.assertEqual(transaction.user, self.owner)

    def test_other_account_cannot_read_or_change_transaction(self):
        data = self.create_transaction()
        detail_url = reverse("transaction-detail", args=[data["id"]])
        other_client = self.login(self.other)
        self.assertEqual(other_client.get(self.list_url).data, [])
        self.assertEqual(other_client.get(detail_url).status_code, 404)
        self.assertEqual(other_client.put(detail_url, self.payload, format="json").status_code, 404)
        self.assertEqual(other_client.patch(detail_url, {"amount": "999.00"}, format="json").status_code, 404)
        self.assertEqual(FinancialTransaction.objects.get(pk=data["id"]).amount, Decimal("100.50"))
        self.assertEqual(other_client.post(self.list_url, self.payload, format="json").status_code, 201)
        self.assertEqual(self.client.get(self.list_url).data, [data])

    def test_authentication_required(self):
        data = self.create_transaction()
        detail_url = reverse("transaction-detail", args=[data["id"]])
        anonymous = APIClient()
        self.assertEqual(anonymous.get(self.categories_url).status_code, 401)
        self.assertEqual(anonymous.get(self.list_url).status_code, 401)
        self.assertEqual(anonymous.post(self.list_url, self.payload, format="json").status_code, 401)
        self.assertEqual(anonymous.get(detail_url).status_code, 401)
        self.assertEqual(anonymous.put(detail_url, self.payload, format="json").status_code, 401)
        self.assertEqual(anonymous.patch(detail_url, self.payload, format="json").status_code, 401)

    def test_date_limit_and_repair_of_existing_future_date(self):
        today = timezone.localdate()
        tomorrow = today + timedelta(days=1)
        self.payload["date"] = tomorrow.isoformat()
        response = self.client.post(self.list_url, self.payload, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("date", response.data)

        self.payload["date"] = today.isoformat()
        pk = self.create_transaction()["id"]
        url = reverse("transaction-detail", args=[pk])
        self.assertEqual(self.client.patch(url, {"date": tomorrow.isoformat()}, format="json").status_code, 400)
        FinancialTransaction.objects.filter(pk=pk).update(date=tomorrow)
        self.assertEqual(self.client.patch(url, {"amount": "5.00"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(url, {"date": today.isoformat()}, format="json").status_code, 200)

    def test_validation(self):
        data = self.create_transaction()
        detail_url = reverse("transaction-detail", args=[data["id"]])
        for field, value in [
            ("category", 99999), ("category", self.income.pk + 0.5), ("category", True),
            ("amount", "-1.00"), ("amount", "0.00"),
            ("amount", "1.001"), ("amount", "10000000000.00"),
            ("date", "2026-02-31"), ("description", "x" * 256),
        ]:
            with self.subTest(field=field, value=value):
                invalid = self.client.post(self.list_url, {**self.payload, field: value}, format="json")
                self.assertEqual(invalid.status_code, 400)
                self.assertIn(field, invalid.data)
                invalid = self.client.patch(detail_url, {field: value}, format="json")
                self.assertEqual(invalid.status_code, 400)
                self.assertIn(field, invalid.data)
        for field in ("category", "date", "amount"):
            invalid_payload = {key: value for key, value in self.payload.items() if key != field}
            response = self.client.post(self.list_url, invalid_payload, format="json")
            self.assertEqual(response.status_code, 400)
            self.assertIn(field, response.data)
        self.assertEqual(FinancialTransaction.objects.count(), 1)

    def test_list_categories(self):
        response = self.client.get(self.categories_url)
        self.assertEqual(response.status_code, 200)
        self.assertIn({"id": self.income.pk, "name": self.income.name, "type": "income"}, response.data)
        self.assertIn({"id": self.expense.pk, "name": self.expense.name, "type": "expense"}, response.data)
