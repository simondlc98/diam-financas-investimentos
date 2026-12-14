from django.contrib.auth.models import User
from django.db import models


class UserProfile(models.Model):
    class RiskProfile(models.TextChoices):
        CONSERVATIVE = "conservative", "Conservador"
        MODERATE = "moderate", "Moderado"
        AGGRESSIVE = "aggressive", "Agressivo"

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    risk_profile = models.CharField(
        max_length=20,
        choices=RiskProfile.choices,
        default=RiskProfile.MODERATE,
    )
    onboarding_completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.user.username} ({self.risk_profile})"


class PortfolioAsset(models.Model):
    class AssetType(models.TextChoices):
        STOCK = "stock", "Ações"
        CRYPTO = "crypto", "Cripto"
        OTHER = "other", "Outros Ativos"

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="assets",
    )
    ticker = models.CharField(max_length=20)
    name = models.CharField(max_length=120)
    asset_type = models.CharField(
        max_length=20,
        choices=AssetType.choices,
        default=AssetType.STOCK,
    )
    quantity = models.DecimalField(max_digits=18, decimal_places=6)
    purchase_price = models.DecimalField(max_digits=14, decimal_places=4)
    purchase_date = models.DateField(null=True, blank=True)
    notes = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.user.username} - {self.ticker} ({self.quantity})"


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
