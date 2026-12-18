from django.contrib.auth.models import User
from rest_framework.test import APITestCase

from core.models import FinancialTransaction, TransactionCategory


class FinanceTests(APITestCase):
    url = "/api/transactions/"

    def setUp(self):
        self.owner = User.objects.create_user(username="owner")
        self.other = User.objects.create_user(username="other")
        self.payload = {
            "category": TransactionCategory.objects.get(name="Salário").pk,
            "amount": "1300.05",
            "date": "2025-03-01",
        }

    def test_isolation_and_editing(self):
        self.client.force_authenticate(self.owner)
        created = self.client.post(self.url, self.payload, format="json")
        self.assertEqual(created.status_code, 201)
        detail = f"{self.url}{created.data['id']}/"

        self.client.force_authenticate(user=None)
        for response in (
            self.client.get(self.url),
            self.client.post(self.url, self.payload, format="json"),
            self.client.get(detail),
            self.client.patch(detail, {"amount": "1"}, format="json"),
            self.client.delete(detail),
        ):
            self.assertIn(response.status_code, [401, 403])

        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.url).json()["transactions"], [])
        self.assertEqual(self.client.get(detail).status_code, 404)
        self.assertEqual(self.client.patch(detail, {"amount": "1"}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(detail).status_code, 404)
        expense = self.client.post(self.url, self.payload | {
            "category": TransactionCategory.objects.get(name="Alimentação").pk,
            "amount": "45.70",
            "user": self.owner.pk,
        }, format="json")
        self.assertEqual(expense.status_code, 201)
        expense_detail = f"{self.url}{expense.data['id']}/"
        self.assertEqual(self.client.get(expense_detail).data["amount"], "45.70")
        self.assertEqual(self.client.get(self.url).json()["transactions"], [expense.data])

        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get(self.url).json()["transactions"], [created.data])
        self.assertEqual(self.client.get(expense_detail).status_code, 404)
        self.assertEqual(self.client.get(detail).data["amount"], "1300.05")
        self.assertEqual(self.client.patch(detail, {"amount": "3.20"}, format="json").data["amount"], "3.20")
        self.assertEqual(self.client.delete(detail).status_code, 204)

        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.patch(expense_detail, {"amount": "46.70"}, format="json").data["amount"], "46.70")

    def test_invalid_movements(self):
        self.client.force_authenticate(self.owner)
        for invalid in [{"amount": "0"}, {"amount": "-1"}, {"amount": "1.235"},
                        {"category": 0}, {"date": "2999-01-01"}]:
            response = self.client.post(self.url, self.payload | invalid, format="json")
            self.assertEqual(response.status_code, 400)


class MonthlySummaryTests(APITestCase):
    url = "/api/transactions/summary/"

    def setUp(self):
        self.owner = User.objects.create_user(username="owner")
        self.other = User.objects.create_user(username="other")
        self.salary = TransactionCategory.objects.get(name="Salário")
        self.food = TransactionCategory.objects.get(name="Alimentação")
        self.housing = TransactionCategory.objects.get(name="Habitação")

    def movement(self, user, category, amount, date):
        return FinancialTransaction.objects.create(
            user=user, category=category, amount=amount, date=date,
        )

    def test_isolation_dates_and_decimal_totals(self):
        self.movement(self.owner, self.salary, "1000.05", "2024-02-01")
        food = self.movement(self.owner, self.food, "40.10", "2024-02-15")
        self.movement(self.owner, self.food, "10.10", "2024-02-29")
        self.movement(self.owner, self.housing, "49.80", "2024-02-29")
        for date in ["2024-01-31", "2024-03-01", "2025-02-01"]:
            self.movement(self.owner, self.housing, "9900.00", date)
        self.movement(self.other, self.salary, "500.00", "2024-02-01")
        self.movement(self.other, self.housing, "800.00", "2024-02-02")

        params = {"year": 2024, "month": 2, "user": self.other.pk}
        self.assertIn(self.client.get(self.url, params).status_code, [401, 403])
        self.client.force_authenticate(self.owner)
        response = self.client.get(self.url, params)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "year": 2024, "month": 2, "income": "1000.05",
            "expense": "100.00", "balance": "900.05",
            "categories": [
                {"id": self.food.pk, "name": self.food.name, "amount": "50.20", "percentage": "50.20"},
                {"id": self.housing.pk, "name": self.housing.name, "amount": "49.80", "percentage": "49.80"},
            ],
        })

        self.assertEqual(self.client.patch(
            f"/api/transactions/{food.pk}/", {"amount": "20.10"}, format="json",
        ).status_code, 200)
        self.assertEqual(self.client.get(self.url, params).json()["expense"], "80.00")

        self.client.force_authenticate(self.other)
        other = self.client.get(self.url, {"year": 2024, "month": 2}).json()
        self.assertEqual(other["income"], "500.00")
        self.assertEqual(other["expense"], "800.00")
        self.assertEqual(other["balance"], "-300.00")
        self.assertEqual(other["categories"], [
            {"id": self.housing.pk, "name": self.housing.name, "amount": "800.00", "percentage": "100.00"},
        ])

    def test_empty_month_and_income_only(self):
        self.movement(self.owner, self.salary, "100.01", "2024-12-31")
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get(self.url, {"year": 2024, "month": 12}).json(), {
            "year": 2024, "month": 12, "income": "100.01",
            "expense": "0.00", "balance": "100.01", "categories": [],
        })
        self.assertEqual(self.client.get(self.url, {"year": 2025, "month": 1}).json(), {
            "year": 2025, "month": 1, "income": "0.00",
            "expense": "0.00", "balance": "0.00", "categories": [],
        })

    def test_invalid_parameters(self):
        self.client.force_authenticate(self.owner)
        for parameters in (
            {}, {"year": 2025}, {"month": 6},
            {"year": 2025, "month": 0}, {"year": 2025, "month": 13},
            {"year": 0, "month": 1}, {"year": 10000, "month": 1},
            {"year": "abc", "month": 6}, {"year": 2025, "month": "1.5"},
        ):
            with self.subTest(parameters=parameters):
                self.assertEqual(self.client.get(self.url, parameters).status_code, 400)
