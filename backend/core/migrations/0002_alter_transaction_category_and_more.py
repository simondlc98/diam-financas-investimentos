# gerado pelo Django 5.2.20 em 2026-12-14 23:09

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0001_initial'),
    ]

    operations = [
        migrations.AlterField(
            model_name='transaction',
            name='category',
            field=models.CharField(default='Ações', max_length=60),
        ),
        migrations.AlterField(
            model_name='transaction',
            name='entry_type',
            field=models.CharField(choices=[('stock', 'Ações'), ('crypto', 'Cripto'), ('other', 'Outros Ativos')], default='stock', max_length=20),
        ),
    ]
