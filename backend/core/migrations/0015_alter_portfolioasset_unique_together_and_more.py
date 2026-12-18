# gerado pelo Django 5.2.20 em 2026-12-18 01:56

from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0014_finance_categories'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AlterUniqueTogether(
            name='portfolioasset',
            unique_together=set(),
        ),
        migrations.AlterField(
            model_name='portfolioasset',
            name='asset_type',
            field=models.CharField(choices=[('stock', 'Ações'), ('real_estate', 'Imobiliário'), ('commodity', 'Commodities'), ('savings', 'Poupanças'), ('crypto', 'Cripto'), ('other', 'Outros Ativos')], default='stock', max_length=20),
        ),
        migrations.AlterField(
            model_name='portfolioasset',
            name='ticker',
            field=models.CharField(blank=True, default='', max_length=20),
        ),
        migrations.AddConstraint(
            model_name='portfolioasset',
            constraint=models.UniqueConstraint(condition=models.Q(('ticker', ''), _negated=True), fields=('user', 'ticker'), name='unique_portfolio_user_ticker'),
        ),
    ]
