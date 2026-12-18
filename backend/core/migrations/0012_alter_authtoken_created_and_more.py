# gerado pelo Django 5.2.20 em 2026-12-15 04:13

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('core', '0011_remove_portfolioasset_notes_and_more'),
    ]

    operations = [
        migrations.AlterField(
            model_name='authtoken',
            name='created',
            field=models.DateTimeField(auto_now_add=True, db_index=True),
        ),
        migrations.AddIndex(
            model_name='assetoperation',
            index=models.Index(fields=['asset', 'executed_at'], name='core_asseto_asset_i_c2e526_idx'),
        ),
    ]
