from types import SimpleNamespace
from unittest.mock import patch

from django.contrib.auth.models import User
from rest_framework.test import APITestCase
from yfinance.exceptions import YFRateLimitError


class MarketNewsTests(APITestCase):
    url = "/api/market/news/"

    def setUp(self):
        self.user = User.objects.create_user(username="news_reader")

    @patch("core.services.news.yf.Search")
    def test_requires_authentication(self, search):
        response = self.client.get(self.url)
        self.assertIn(response.status_code, [401, 403])
        search.assert_not_called()

    @patch("core.services.news.yf.Search")
    def test_general_feed_normalizes_and_filters_articles(self, search):
        recent_article = {
            "title": " Recent news ",
            "publisher": " Financial Times ",
            "providerPublishTime": 1766059200,
            "link": "https://example.com/recent",
        }
        older_article = {
            "title": "Earlier news",
            "publisher": "Reuters",
            "providerPublishTime": 1765972800,
            "link": "https://www.example.org/earlier",
        }
        articles = [older_article, recent_article, recent_article, None, {}]
        for unsafe in (
            "javascript:alert(1)", "data:text/html,test", "/relative", "https://",
            "//example.com/news", "https://example.com\\@bad.com", "https://user:pass@example.com",
        ):
            articles.append({**recent_article, "link": unsafe})
        articles.append({**recent_article, "providerPublishTime": float("inf")})
        search.return_value = SimpleNamespace(news=articles, response={"news": articles})

        self.client.force_authenticate(self.user)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"news": [
            {"title": "Recent news", "source": "Financial Times", "published_at": "2025-12-18T12:00:00Z",
             "url": "https://example.com/recent"},
            {"title": "Earlier news", "source": "Reuters", "published_at": "2025-12-17T12:00:00Z",
             "url": "https://www.example.org/earlier"},
        ]})
        search.assert_called_once_with("stock market", max_results=0, news_count=20, timeout=10)

    @patch("core.services.news.yf.Search")
    def test_empty_feed(self, search):
        search.return_value = SimpleNamespace(news=[], response={"news": []})
        self.client.force_authenticate(self.user)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"news": []})

    @patch("core.services.news.yf.Search")
    def test_provider_failure(self, search):
        self.client.force_authenticate(self.user)
        search.side_effect = YFRateLimitError()
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "Não foi possível consultar as notícias financeiras."})

        search.side_effect = None
        search.return_value = SimpleNamespace(news=[], response={})
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 503)
