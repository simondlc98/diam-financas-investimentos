import logging
from datetime import datetime, timezone
from urllib.parse import urlsplit

import yfinance as yf
from django.core.exceptions import ValidationError
from django.core.validators import URLValidator

logger = logging.getLogger(__name__)
validate_news_url = URLValidator(schemes=["http", "https"])


class NewsProviderError(Exception):
    pass


def _safe_url(value):
    if not isinstance(value, str) or "\\" in value:
        return None
    try:
        validate_news_url(value)
        parts = urlsplit(value)
        if parts.username is None and parts.password is None:
            return value
    except (ValidationError, ValueError):
        pass
    return None


def _published_at(value):
    try:
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            date = datetime.fromtimestamp(value, tz=timezone.utc)
        elif isinstance(value, str):
            date = datetime.fromisoformat(value)
            if date.tzinfo is None:
                return None
        else:
            return None
        return date.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except (ValueError, OverflowError, OSError):
        return None


def _normalize_article(article):
    if not isinstance(article, dict):
        return None

    title = article.get("title")
    source = article.get("publisher")
    published_at = _published_at(article.get("providerPublishTime"))
    url = _safe_url(article.get("link"))

    if not all(isinstance(value, str) and value.strip() for value in (title, source)):
        return None
    if not published_at or not url:
        return None

    return {
        "title": title.strip(),
        "source": source.strip(),
        "published_at": published_at,
        "url": url,
    }


def fetch_market_news():
    # pesquisa notícias gerais do mercado financeiro, independentemente de qualquer carteira
    try:
        search = yf.Search("stock market", max_results=0, news_count=20, timeout=10)
        articles = search.news
        if not isinstance(articles, list) or "news" not in search.response:
            raise NewsProviderError("Unexpected market news response.")
    except Exception as exc:
        logger.warning("Market news provider failed: %s", type(exc).__name__)
        raise NewsProviderError from exc

    news = []
    seen_urls = set()
    for article in articles:
        normalized = _normalize_article(article)
        if normalized is not None and normalized["url"] not in seen_urls:
            seen_urls.add(normalized["url"])
            news.append(normalized)

    news.sort(key=lambda article: datetime.fromisoformat(article["published_at"]), reverse=True)
    return news
