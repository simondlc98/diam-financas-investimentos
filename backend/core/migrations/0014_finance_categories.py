from django.db import migrations


def seed_categories(apps, schema_editor):
    category = apps.get_model("core", "TransactionCategory")
    groups = {
        "expense": ["Alimentação", "Habitação", "Transportes", "Lazer", "Água, luz e gás", "Outros"],
        "income": ["Salário", "Ofertas recebidas"],
    }
    category.objects.using(schema_editor.connection.alias).bulk_create([
        category(kind=kind, name=name)
        for kind, names in groups.items() for name in names
    ], ignore_conflicts=True)


class Migration(migrations.Migration):
    dependencies = [("core", "0013_transactioncategory_financialtransaction")]
    operations = [migrations.RunPython(seed_categories, migrations.RunPython.noop)]
