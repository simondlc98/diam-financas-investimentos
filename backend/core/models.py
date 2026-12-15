from django.contrib.auth.models import User
from django.db import models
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
    # Yahoo Finance uses '-' for share classes (e.g. BRK-A), TradingView uses '.' (NYSE:BRK.A)
    tv_ticker = symbol.replace("-", ".") if "-" in symbol else symbol
    tv_exchange = YFINANCE_TO_TV_EXCHANGE.get((exchange or "").strip().upper())
    if tv_exchange and ":" not in tv_ticker:
        return f"{tv_exchange}:{tv_ticker}"
    return tv_ticker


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
    quantity = models.DecimalField(max_digits=20, decimal_places=8)
    purchase_price = models.DecimalField(max_digits=20, decimal_places=8)
    purchase_date = models.DateField(null=True, blank=True)
    notes = models.CharField(max_length=255, blank=True, default="")
    market_snapshot = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def save(self, *args, **kwargs):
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
    ticker = models.CharField(max_length=20, db_index=True)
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
