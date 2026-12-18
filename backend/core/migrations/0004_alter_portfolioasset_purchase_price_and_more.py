# gerado pelo Django 5.2.20 em 2026-12-14 23:35

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0003_portfolioasset_userprofile'),
    ]

    operations = [
        migrations.AlterField(
            model_name='portfolioasset',
            name='purchase_price',
            field=models.DecimalField(decimal_places=8, max_digits=20),
        ),
        migrations.AlterField(
            model_name='portfolioasset',
            name='quantity',
            field=models.DecimalField(decimal_places=8, max_digits=20),
        ),
    ]
