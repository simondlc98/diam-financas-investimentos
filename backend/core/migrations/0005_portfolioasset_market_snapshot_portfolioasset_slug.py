# gerado pelo Django 5.2.20 em 2026-12-14 23:40

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0004_alter_portfolioasset_purchase_price_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='portfolioasset',
            name='market_snapshot',
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name='portfolioasset',
            name='slug',
            field=models.SlugField(blank=True),
        ),
    ]
