from django.contrib.auth.models import User
from django.db import models


class Transaction(models.Model):
    class EntryType(models.TextChoices):
        INCOME = "income", "Receita"
        EXPENSE = "expense", "Despesa"
        INVESTMENT = "investment", "Investimento"

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="transactions",
    )
    title = models.CharField(max_length=120)
    category = models.CharField(max_length=60, default="Geral")
    entry_type = models.CharField(
        max_length=20,
        choices=EntryType.choices,
        default=EntryType.EXPENSE,
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    date = models.DateField(auto_now_add=True)

    class Meta:
        ordering = ["-date", "-id"]

    def __str__(self):
        return f"{self.user.username} - {self.title} ({self.amount})"
