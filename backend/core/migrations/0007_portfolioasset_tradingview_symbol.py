# gerado pelo Django 5.2.20 em 2026-12-15 02:50

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0006_stocksyncmetadata_stockdailyhistory'),
    ]

    operations = [
        migrations.AddField(
            model_name='portfolioasset',
            name='tradingview_symbol',
            field=models.CharField(blank=True, default='', max_length=40),
        ),
    ]
