import binascii
import os
from decimal import Decimal

from django.contrib.auth.models import User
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
    # converte um ticker do Yahoo Finance para o símbolo do widget TradingView (Coinbase para criptomoedas)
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
    # token de sessão expirável para vários dispositivos, armazenado em cookies HttpOnly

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
        REAL_ESTATE = "real_estate", "Imobiliário"
        COMMODITY = "commodity", "Commodities"
        SAVINGS = "savings", "Poupanças"
        CRYPTO = "crypto", "Cripto"
        OTHER = "other", "Outros Ativos"

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="assets",
    )
    ticker = models.CharField(max_length=20, blank=True, default="")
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
        constraints = [
            models.UniqueConstraint(
                fields=["user", "ticker"],
                condition=~models.Q(ticker=""),
                name="unique_portfolio_user_ticker",
            ),
        ]
        ordering = ["-created_at", "-id"]

    @property
    def is_manual(self):
        return not self.ticker

    @property
    def purchase_date(self):
        return self.operations.filter(
            operation_type=AssetOperation.OperationType.BUY
        ).order_by("executed_at").values_list("executed_at", flat=True).first()

    @property
    def invested_value(self):
        operations = self._chronological_operations()
        if not operations:
            return self.quantity * self.purchase_price
        _, cost_basis = self._operation_totals(operations)
        return cost_basis

    def _chronological_operations(self):
        prefetched = getattr(self, "_prefetched_objects_cache", {}).get("operations")
        if prefetched is not None:
            return sorted(prefetched, key=lambda op: (op.executed_at, op.id))
        return list(self.operations.order_by("executed_at", "id"))

    def _operation_totals(self, operations):
        qty = Decimal("0")
        cost_basis = Decimal("0")
        for op in operations:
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
        return qty, cost_basis

    def recalculate_from_operations(self):
        # recalcula a quantidade e o preço médio ponderado de compra por ordem cronológica
        qty, cost_basis = self._operation_totals(self.operations.order_by("executed_at", "id"))
        self.quantity = qty
        self.purchase_price = (cost_basis / qty) if qty > 0 else Decimal("0")
        self.save(update_fields=["quantity", "purchase_price"])

    def save(self, *args, **kwargs):
        self.ticker = (self.ticker or "").strip().upper()
        if not self.slug:
            base = (slugify(self.ticker or self.name) or "ativo")[:40]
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
        if self.ticker and not self.tradingview_symbol:
            exchange = (self.market_snapshot or {}).get("exchange")
            self.tradingview_symbol = to_tradingview_symbol(
                self.ticker, self.asset_type, exchange=exchange
            )
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.user.username} - {self.ticker or self.name} ({self.quantity})"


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
    class Kind(models.TextChoices):
        INCOME = "income", "Receita"
        EXPENSE = "expense", "Despesa"

    name = models.CharField(max_length=60)
    kind = models.CharField(max_length=7, choices=Kind.choices)

    class Meta:
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(fields=["kind", "name"], name="unique_category_kind_name")
        ]

    def __str__(self):
        return self.name


class FinancialTransaction(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    category = models.ForeignKey(TransactionCategory, on_delete=models.PROTECT)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    date = models.DateField()
    description = models.CharField(max_length=180, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-date", "-id"]
        indexes = [models.Index(fields=["user", "date"])]
        constraints = [
            models.CheckConstraint(condition=models.Q(amount__gt=0), name="positive_transaction_amount")
        ]


class StockComparisonLog(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="stock_comparisons")
    ticker_a = models.CharField(max_length=20)
    ticker_b = models.CharField(max_length=20)
    created_at = models.DateTimeField(auto_now_add=True)

class UserMessages(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="messages")
    message_type = models.CharField(max_length=50)
    content = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.user.username} - {self.message_type} - {self.content}"
