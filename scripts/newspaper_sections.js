/** Country boundaries come from headings, never navigation or category links. */
export function extractCountryListings(html) {
  const listings = [];
  const sections = html.split(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/gi);
  for (let i = 1; i < sections.length; i += 2) {
    const flag = sections[i].match(/\bfi-([a-z]{2})\b/i);
    const country = flag ? flag[1].toUpperCase().replace(/^GB$/, 'UK') : null;
    for (const anchor of (sections[i + 1] || '').matchAll(/<a\b([^>]+)>/gi)) {
      const slug = anchor[1].match(/href=["']\/([^/"']+)\/["']/i)?.[1];
      if (!slug || slug.endsWith('-newspapers') || ['newspaper-list', 'world-newspapers'].includes(slug)) continue;
      listings.push({ slug, country });
    }
  }
  return listings;
}
