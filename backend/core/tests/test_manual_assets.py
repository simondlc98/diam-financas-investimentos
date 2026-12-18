from unittest.mock import patch

from django.contrib.auth.models import User
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase


class ManualAssetTests(APITestCase):
    def setUp(self):
        self.client.default_format = "json"
        self.owner = User.objects.create_user(username="manual-owner")
        self.other = User.objects.create_user(username="manual-other")

    def test_multiple_manual_positions_and_operations(self):
        self.client.force_authenticate(self.owner)
        assets = []
        with patch("core.api.views.portfolio.get_cached_quote") as quote:
            for asset_type in ("real_estate", "commodity", "savings", "stock"):
                response = self.client.post(reverse("asset-create"), {
                    "name": "Posição manual",
                    "asset_type": asset_type,
                    "quantity": "2",
                    "purchase_price": "100",
                    "executed_at": "2025-01-02",
                })
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                self.assertEqual(response.data["ticker"], "")
                self.assertEqual(response.data["invested_value"], "200.00")
                self.assertEqual(response.data["purchase_date"], "2025-01-02")
                self.assertTrue(response.data["is_manual"])
                assets.append(response.data)

            self.assertEqual(len({asset["slug"] for asset in assets}), 4)
            asset = assets[0]
            sale = self.client.post(reverse("asset-create"), {
                "asset_id": asset["id"],
                "quantity": "1",
                "purchase_price": "130",
                "executed_at": "2025-02-02",
                "operation_type": "sell",
            })
            self.assertEqual(sale.status_code, status.HTTP_201_CREATED)
            self.assertEqual(sale.data["invested_value"], "100.00")
            detail = self.client.get(reverse("asset-detail", kwargs={"slug": asset["slug"]}))
            self.assertEqual(detail.data["current_value"], "100.00")
            self.assertEqual(len(detail.data["purchases"]), 2)
            quote.assert_not_called()

        dashboard = self.client.get(reverse("dashboard"))
        self.assertEqual(dashboard.data["summary"]["total_invested"], "700.00")
        self.assertEqual(dashboard.data["summary"]["real_estate"], "100.00")
        self.assertEqual(dashboard.data["summary"]["commodities"], "200.00")
        self.assertEqual(dashboard.data["summary"]["savings"], "200.00")
        self.assertFalse(dashboard.data["has_stale_quotes"])
        self.assertEqual(self.client.get(reverse("portfolio-symbols")).data["symbols"], [])
        self.assertEqual(self.client.post(reverse("market-refresh")).data["refreshed"], [])

        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(reverse("dashboard")).data["assets"], [])
        self.assertEqual(
            self.client.get(reverse("asset-detail", kwargs={"slug": asset["slug"]})).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.post(reverse("asset-create"), {
            "asset_id": asset["id"],
            "quantity": "1",
            "purchase_price": "50",
        }).status_code, status.HTTP_404_NOT_FOUND)

    def test_manual_position_requires_name_and_anonymous_access_is_denied(self):
        payload = {"quantity": "1", "purchase_price": "100", "asset_type": "savings"}
        self.assertEqual(self.client.post(reverse("asset-create"), payload).status_code,
                         status.HTTP_401_UNAUTHORIZED)
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.post(reverse("asset-create"), payload).status_code,
                         status.HTTP_400_BAD_REQUEST)
