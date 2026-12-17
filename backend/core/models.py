import binascii
import os
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone
from django.utils.text import slugify

YFINANCE_TO_TV_EXCHANGE = {
    "NMS": "NASDAQ",
    "NGM": "NASDAQ",
    "NCM": "NASDAQ",
    "NAS": "NASDAQ",
    "NYQ": "NYSE",
    "ASE": "AMEX",
    "PCX": "AMEX",
    "GER": "XETR",
    "LIS": "EURONEXT",
    "PAR": "EURONEXT",
    "AMS": "EURONEXT",
    "BRU": "EURONEXT",
    "LSE": "LSE",
    "TOR": "TSX",
}


def to_tradingview_symbol(raw_ticker, asset_type=None, exchange=None):
    """Map a Yahoo Finance ticker to a TradingView widget symbol (Coinbase for crypto)."""
    symbol = (raw_ticker or "").strip().upper()
    is_crypto = asset_type == "crypto" or symbol.endswith(("-USD", "-EUR", "-GBP"))
    if is_crypto:
        clean = symbol.replace("-", "")
        if not clean.endswith(("USD", "EUR", "GBP", "USDT")):
            clean = f"{clean}USD"
        return f"COINBASE:{clean}"
    if symbol.endswith(".DE"):
        return f"XETR:{symbol[:-3]}"
    if symbol.endswith(".LS"):
        return f"EURONEXT:{symbol[:-3]}"
    if symbol.endswith(".PA"):
        return f"EURONEXT:{symbol[:-3]}"
    if symbol.endswith(".AS"):
        return f"EURONEXT:{symbol[:-3]}"
    if symbol.endswith(".L"):
        return f"LSE:{symbol[:-2]}"
    tv_ticker = symbol.replace("-", ".") if "-" in symbol else symbol
    tv_exchange = YFINANCE_TO_TV_EXCHANGE.get((exchange or "").strip().upper())
    if tv_exchange and ":" not in tv_ticker:
        return f"{tv_exchange}:{tv_ticker}"
    return tv_ticker


class AuthToken(models.Model):
    """Multi-device expiring session token stored in HttpOnly cookies."""

    key = models.CharField(max_length=40, primary_key=True)
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="auth_tokens",
    )
    created = models.DateTimeField(auto_now_add=True, db_index=True)

    def save(self, *args, **kwargs):
        if not self.key:
            self.key = binascii.hexlify(os.urandom(20)).decode()
        return super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.user.username} ({self.key[:8]}...)"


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
    slug = models.SlugField(max_length=50, blank=True)
    tradingview_symbol = models.CharField(max_length=40, blank=True, default="")
    name = models.CharField(max_length=120)
    asset_type = models.CharField(
        max_length=20,
        choices=AssetType.choices,
        default=AssetType.STOCK,
    )
    quantity = models.DecimalField(max_digits=20, decimal_places=8, default=Decimal("0"))
    purchase_price = models.DecimalField(max_digits=20, decimal_places=8, default=Decimal("0"))
    market_snapshot = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "ticker")
        ordering = ["-created_at", "-id"]

    def recalculate_from_operations(self):
        """Recompute quantity and weighted average buy price chronologically."""
        qty = Decimal("0")
        cost_basis = Decimal("0")
        for op in self.operations.order_by("executed_at", "id"):
            if op.operation_type == AssetOperation.OperationType.BUY:
                cost_basis += op.quantity * op.unit_price
                qty += op.quantity
            elif op.operation_type == AssetOperation.OperationType.SELL:
                if op.quantity > qty:
                    raise ValueError(
                        f"Saldo insuficiente na data {op.executed_at.isoformat()} para vender {op.quantity}."
                    )
                avg = (cost_basis / qty) if qty > 0 else Decimal("0")
                cost_basis -= op.quantity * avg
                qty -= op.quantity
        self.quantity = qty
        self.purchase_price = (cost_basis / qty) if qty > 0 else Decimal("0")
        self.save(update_fields=["quantity", "purchase_price"])

    def save(self, *args, **kwargs):
        self.ticker = (self.ticker or "").strip().upper()
        if not self.slug:
            base = slugify(self.ticker) or "ativo"
            candidate = base
            counter = 2
            while (
                PortfolioAsset.objects.filter(user=self.user, slug=candidate)
                .exclude(pk=self.pk)
                .exists()
            ):
                candidate = f"{base}-{counter}"
                counter += 1
            self.slug = candidate
        if not self.tradingview_symbol:
            exchange = (self.market_snapshot or {}).get("exchange")
            self.tradingview_symbol = to_tradingview_symbol(
                self.ticker, self.asset_type, exchange=exchange
            )
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.user.username} - {self.ticker} ({self.quantity})"


class AssetOperation(models.Model):
    class OperationType(models.TextChoices):
        BUY = "buy", "Compra"
        SELL = "sell", "Venda"

    asset = models.ForeignKey(
        PortfolioAsset,
        on_delete=models.CASCADE,
        related_name="operations",
    )
    operation_type = models.CharField(
        max_length=10,
        choices=OperationType.choices,
        default=OperationType.BUY,
    )
    quantity = models.DecimalField(max_digits=20, decimal_places=8)
    unit_price = models.DecimalField(max_digits=20, decimal_places=8)
    executed_at = models.DateField(default=timezone.localdate)
    notes = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["asset", "executed_at"]),
        ]
        ordering = ["-executed_at", "-id"]

    def __str__(self):
        return f"{self.asset.ticker} {self.operation_type} {self.quantity} @ {self.unit_price}"


class StockSyncMetadata(models.Model):
    ticker = models.CharField(max_length=20, unique=True)
    last_synced_date = models.DateField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.ticker} (último sync: {self.last_synced_date})"


class MarketQuoteCache(models.Model):
    ticker = models.CharField(max_length=20, unique=True)
    data = models.JSONField(default=dict, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.ticker} (cache: {self.updated_at})"


class StockDailyHistory(models.Model):
    ticker = models.CharField(max_length=20)
    date = models.DateField()
    open_price = models.DecimalField(max_digits=16, decimal_places=4)
    high_price = models.DecimalField(max_digits=16, decimal_places=4)
    low_price = models.DecimalField(max_digits=16, decimal_places=4)
    close_price = models.DecimalField(max_digits=16, decimal_places=4)
    volume = models.BigIntegerField(default=0)

    class Meta:
        unique_together = ("ticker", "date")
        ordering = ["date"]

    def __str__(self):
        return f"{self.ticker} {self.date}: {self.close_price}"


class TransactionCategory(models.Model):
    class Type(models.TextChoices):
        INCOME = "income", "Receita"
        EXPENSE = "expense", "Despesa"

    name = models.CharField(max_length=60)
    type = models.CharField(max_length=10, choices=Type.choices)

    class Meta:
        ordering = ["type", "name"]
        constraints = [
            models.UniqueConstraint(fields=["name", "type"], name="unique_transaction_category"),
            models.CheckConstraint(condition=models.Q(type__in=["income", "expense"]), name="valid_transaction_category_type"),
        ]

    def __str__(self):
        return self.name


class FinancialTransaction(models.Model):
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="financial_transactions",
    )
    category = models.ForeignKey(
        "TransactionCategory",
        on_delete=models.PROTECT,
        related_name="financial_transactions",
    )
    amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
    )
    date = models.DateField()
    description = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-date", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0),
                name="financial_transaction_amount_positive",
            ),
        ]

    def __str__(self):
        return f"{self.user.username} - {self.category.name}: {self.amount}"
