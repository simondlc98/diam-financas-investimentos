from importlib import import_module
from types import SimpleNamespace

from django.apps import apps
from django.db import IntegrityError, connection, transaction
from django.test import TestCase

from core.models import TransactionCategory


class TransactionCategoryTests(TestCase):
    def test_default_categories_and_idempotent_seed(self):
        expected = {
            ("Alimentação", "expense"),
            ("Habitação", "expense"),
            ("Transportes", "expense"),
            ("Lazer", "expense"),
            ("Outros", "expense"),
            ("Salário", "income"),
        }
        self.assertEqual(set(TransactionCategory.objects.values_list("name", "type")), expected)
        migration = import_module("core.migrations.0013_transactioncategory")
        migration.seed_categories(apps, SimpleNamespace(connection=connection))
        self.assertEqual(TransactionCategory.objects.count(), len(expected))

    def test_database_rejects_duplicate_category_and_invalid_type(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            TransactionCategory.objects.create(name="Lazer", type=TransactionCategory.Type.EXPENSE)
        with self.assertRaises(IntegrityError), transaction.atomic():
            TransactionCategory.objects.create(name="Teste", type="investment")
