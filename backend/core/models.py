from django.contrib.auth.models import User
from django.db import models


class Transaction(models.Model):
    class AssetType(models.TextChoices):
        STOCK = "stock", "Ações"
        CRYPTO = "crypto", "Cripto"
        OTHER = "other", "Outros Ativos"

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="transactions",
    )
    title = models.CharField(max_length=120)
    category = models.CharField(max_length=60, default="Ações")
    entry_type = models.CharField(
        max_length=20,
        choices=AssetType.choices,
        default=AssetType.STOCK,
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    date = models.DateField(auto_now_add=True)

    class Meta:
        ordering = ["-date", "-id"]

    def __str__(self):
        return f"{self.user.username} - {self.title} ({self.amount})"
