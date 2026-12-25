"""Stories in the published news about a pay broadcaster showing something for free.

The refresh marks DAZN's own offers by itself (app/free_offers.py). Offers from other broadcasters
have no page it can trust, so a person has to check them: this prints one line per story,
`link<TAB>title`, and the workflow opens a GitHub issue for each new one.

Usage: python backend/free_news_alert.py news.json matches.json
"""
import json
import re
import sys
import unicodedata

FREE = re.compile(r'\b(?:gratis|gratuit[oa]s?|gratuitamente|a borla|sinal aberto|canal aberto|sem (?:necessidade de )?subscricao)\b')
PAY = re.compile(r'\b(?:dazn|sport ?tv|benfica tv|btv|disney ?\+|prime video|hbo max)')


def plain(text):
    return ''.join(c for c in unicodedata.normalize('NFKD', text or '') if not unicodedata.combining(c)).lower()


def stories_to_check(articles, matches):
    marked = [m for m in matches if m.get('free_channels')]
    found = []
    for article in articles:
        lead = plain(' '.join([article['title'], *article['paragraphs'][:2]]))
        if not (FREE.search(lead) and PAY.search(lead)):
            continue
        text = plain(' '.join([article['title'], *article['paragraphs']]))
        # Already on the site: the story names both clubs of a game marked as free.
        if any(plain(m['home_team']) in text and plain(m['away_team']) in text for m in marked):
            continue
        found.append(article)
    return found


if __name__ == '__main__':
    news, guide = (json.load(open(path, encoding='utf-8')) for path in sys.argv[1:3])
    for story in stories_to_check(news, [m for group in guide['groups'] for m in group['matches']]):
        print(story['link'], re.sub(r'\s+', ' ', story['title']), sep='\t')
