# gerado pelo Django 5.2.20 em 2026-12-15 02:36

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0005_portfolioasset_market_snapshot_portfolioasset_slug'),
    ]

    operations = [
        migrations.CreateModel(
            name='StockSyncMetadata',
            fields=[
                ('id', models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('ticker', models.CharField(max_length=20, unique=True)),
                ('last_synced_date', models.DateField(blank=True, null=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
        ),
        migrations.CreateModel(
            name='StockDailyHistory',
            fields=[
                ('id', models.AutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('ticker', models.CharField(db_index=True, max_length=20)),
                ('date', models.DateField()),
                ('open_price', models.DecimalField(decimal_places=4, max_digits=16)),
                ('high_price', models.DecimalField(decimal_places=4, max_digits=16)),
                ('low_price', models.DecimalField(decimal_places=4, max_digits=16)),
                ('close_price', models.DecimalField(decimal_places=4, max_digits=16)),
                ('volume', models.BigIntegerField(default=0)),
            ],
            options={
                'ordering': ['date'],
                'unique_together': {('ticker', 'date')},
            },
        ),
    ]
