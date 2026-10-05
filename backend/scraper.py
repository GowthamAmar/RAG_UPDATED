# backend/scraper.py

import time
from collections import deque
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup


def normalize_url(url):
    return urlparse(url)._replace(fragment="").geturl()


def is_same_domain(base_url, target_url):
    return urlparse(base_url).netloc == urlparse(target_url).netloc


def extract_page(url, timeout=15, user_agent="Mozilla/5.0 (compatible; RAGBot/1.0)", remove_nav=True):
    try:
        response = requests.get(url, headers={"User-Agent": user_agent}, timeout=timeout)
        response.raise_for_status()

        soup = BeautifulSoup(response.text, "html.parser")

        tags = ["script", "style", "noscript"]
        if remove_nav:
            tags += ["header", "footer", "nav", "aside"]

        for element in soup(tags):
            element.decompose()

        text = soup.get_text(separator=" ", strip=True)

        links = [
            normalize_url(urljoin(url, a["href"]))
            for a in soup.find_all("a", href=True)
        ]

        return text, links

    except Exception as e:
        print(f"Error scraping {url}: {e}")
        return "", []


def scrape_website(
    start_url,
    max_pages=5,
    timeout=15,
    delay=0.0,
    same_domain_only=True,
    remove_nav=True,
    user_agent="Mozilla/5.0 (compatible; RAGBot/1.0)",
):
    start_url = normalize_url(start_url)

    visited = set()
    queued = {start_url}
    queue = deque([start_url])
    scraped_pages = []

    while queue and len(scraped_pages) < max_pages:
        current_url = queue.popleft()

        if current_url in visited:
            continue

        visited.add(current_url)

        print(f"Scraping page {len(scraped_pages) + 1}/{max_pages}: {current_url}")

        text, links = extract_page(current_url, timeout, user_agent, remove_nav)

        if text:
            scraped_pages.append({"url": current_url, "text": text})

        for link in links:
            if link in visited or link in queued:
                continue
            if urlparse(link).scheme not in ("http", "https"):
                continue
            if same_domain_only and not is_same_domain(start_url, link):
                continue
            queued.add(link)
            queue.append(link)

        if delay > 0 and queue:
            time.sleep(delay)

    print(f"Scraping completed. {len(scraped_pages)} pages scraped.")
    return scraped_pages
