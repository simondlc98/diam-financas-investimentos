# gerado pelo Django 5.2.20 em 2026-12-15 03:59

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0010_alter_assetoperation_id_alter_marketquotecache_id_and_more'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.RemoveField(
            model_name='portfolioasset',
            name='notes',
        ),
        migrations.RemoveField(
            model_name='portfolioasset',
            name='purchase_date',
        ),
        migrations.AlterField(
            model_name='stockdailyhistory',
            name='ticker',
            field=models.CharField(max_length=20),
        ),
        migrations.CreateModel(
            name='AuthToken',
            fields=[
                ('key', models.CharField(max_length=40, primary_key=True, serialize=False)),
                ('created', models.DateTimeField(auto_now_add=True)),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='auth_tokens', to=settings.AUTH_USER_MODEL)),
            ],
        ),
    ]
