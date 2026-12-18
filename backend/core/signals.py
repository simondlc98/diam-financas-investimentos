import logging
from django.db import transaction
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from .models import PortfolioAsset
from .services.market import sync_stock_history
from .services.optimization_cache import bump_user_mc_cache_version

logger = logging.getLogger(__name__)


@receiver(post_save, sender=PortfolioAsset)
def on_portfolio_asset_saved(sender, instance, created, **kwargs):
    user_id = instance.user_id
    ticker = (instance.ticker or "").strip().upper()
    is_stock = (
        instance.asset_type == PortfolioAsset.AssetType.STOCK
        and instance.quantity > 0
    )

    def _after_commit():
        bump_user_mc_cache_version(user_id)
        if created and is_stock and ticker:
            try:
                sync_stock_history(ticker)
                bump_user_mc_cache_version(user_id)
            except Exception:
                logger.warning(
                    "Falha ao sincronizar histórico inicial de %s",
                    ticker,
                    exc_info=True,
                )

    transaction.on_commit(_after_commit)


@receiver(post_delete, sender=PortfolioAsset)
def on_portfolio_asset_deleted(sender, instance, **kwargs):
    user_id = instance.user_id
    transaction.on_commit(lambda: bump_user_mc_cache_version(user_id))
