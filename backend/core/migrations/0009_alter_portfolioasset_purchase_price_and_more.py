# gerado pelo Django 5.2.20 em 2026-12-15 03:44

import django.db.models.deletion
import django.utils.timezone
from decimal import Decimal
from django.conf import settings
from django.db import migrations, models


def backfill_operations_and_merge_positions(apps, schema_editor):
    PortfolioAsset = apps.get_model('core', 'PortfolioAsset')
    AssetOperation = apps.get_model('core', 'AssetOperation')

    grouped = {}
    for asset in PortfolioAsset.objects.order_by('id'):
        key = (asset.user_id, (asset.ticker or '').strip().upper())
        grouped.setdefault(key, []).append(asset)

    for (_user_id, ticker), rows in grouped.items():
        primary = rows[0]
        total_qty = Decimal('0')
        total_cost = Decimal('0')

        for row in rows:
            AssetOperation.objects.create(
                asset=primary,
                operation_type='buy',
                quantity=row.quantity,
                unit_price=row.purchase_price,
                executed_at=row.purchase_date or django.utils.timezone.localdate(),
                notes=row.notes or '',
            )
            total_qty += row.quantity
            total_cost += row.quantity * row.purchase_price

        for dup in rows[1:]:
            dup.delete()

        primary.ticker = ticker
        primary.quantity = total_qty
        primary.purchase_price = (total_cost / total_qty) if total_qty > 0 else Decimal('0')
        primary.save(update_fields=['ticker', 'quantity', 'purchase_price'])


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0008_marketquotecache'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AlterField(
            model_name='portfolioasset',
            name='purchase_price',
            field=models.DecimalField(decimal_places=8, default=Decimal('0'), max_digits=20),
        ),
        migrations.AlterField(
            model_name='portfolioasset',
            name='quantity',
            field=models.DecimalField(decimal_places=8, default=Decimal('0'), max_digits=20),
        ),
        migrations.CreateModel(
            name='AssetOperation',
            fields=[
                ('id', models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('operation_type', models.CharField(choices=[('buy', 'Compra'), ('sell', 'Venda')], default='buy', max_length=10)),
                ('quantity', models.DecimalField(decimal_places=8, max_digits=20)),
                ('unit_price', models.DecimalField(decimal_places=8, max_digits=20)),
                ('executed_at', models.DateField(default=django.utils.timezone.localdate)),
                ('notes', models.CharField(blank=True, default='', max_length=255)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('asset', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='operations', to='core.portfolioasset')),
            ],
            options={
                'ordering': ['-executed_at', '-id'],
            },
        ),
        migrations.RunPython(backfill_operations_and_merge_positions, migrations.RunPython.noop),
        migrations.AlterUniqueTogether(
            name='portfolioasset',
            unique_together={('user', 'ticker')},
        ),
        migrations.DeleteModel(
            name='Transaction',
        ),
    ]
