from datetime import date
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.test import TestCase
from django.utils import timezone

from ..models import FinancialTransaction, TransactionCategory


class FinancialTransactionTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="finance-owner")
        self.category = TransactionCategory.objects.create(
            name="Teste de despesas", type="expense"
        )
        self.fields = {
            "user": self.user,
            "category": self.category,
            "amount": Decimal("123.45"),
            "date": date(2026, 3, 10),
            "description": "Compras",
        }

    def test_persistence(self):
        movement = FinancialTransaction.objects.create(**self.fields)
        movement.refresh_from_db()

        self.assertEqual(movement.user, self.user)
        self.assertEqual(movement.category, self.category)
        self.assertEqual(movement.amount, self.fields["amount"])
        self.assertEqual(movement.date, self.fields["date"])
        self.assertEqual(movement.description, self.fields["description"])
        self.assertTrue(timezone.is_aware(movement.created_at))

    def test_amount_must_be_positive(self):
        for amount in (Decimal("0.00"), Decimal("-1.00")):
            with self.subTest(amount=amount):
                fields = {**self.fields, "amount": amount}
                with self.assertRaises(ValidationError):
                    FinancialTransaction(**fields).full_clean()
                with self.assertRaises(IntegrityError), transaction.atomic():
                    FinancialTransaction.objects.create(**fields)

    def test_category_cannot_be_deleted_while_in_use(self):
        FinancialTransaction.objects.create(**self.fields)
        with self.assertRaises(ProtectedError):
            self.category.delete()

    def test_deleting_owner_removes_movements(self):
        movement = FinancialTransaction.objects.create(**self.fields)
        self.user.delete()
        self.assertFalse(FinancialTransaction.objects.filter(pk=movement.pk).exists())
