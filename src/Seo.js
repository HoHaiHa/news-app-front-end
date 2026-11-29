import { useEffect } from 'react';

export default function Seo({ title, description, image, canonical, type = 'website', noindex = false, jsonLd, defaultTitle, defaultDescription, defaultImage }) {
  useEffect(() => {
    const normalizedTitle = (title || '').replace(/\s[-|]\s(?:VnExpress|Newsora)\s*$/i, '');
    const fullTitle = normalizedTitle ? `${normalizedTitle} | Newsora` : ((defaultTitle || '').replace(/VnExpress/gi, 'Newsora') || (/^\/us(?:\/|$)/i.test(window.location.pathname) ? 'Newsora — News and perspectives' : 'Newsora — Tin tức và góc nhìn đa chiều'));
    const english = /^\/us(?:\/|$)/i.test(window.location.pathname);
    const metaDescription = description || defaultDescription || (english ? 'The latest news and perspectives, clearly reported.' : 'Tin tức mới nhất và góc nhìn đa chiều, được trình bày rõ ràng.');
    const canonicalUrl = canonical || `${window.location.origin}${window.location.pathname}`;
    document.title = fullTitle;
    const setMeta = (selector, attr, value, create) => {
      if (!value) return;
      let node = document.head.querySelector(selector);
      if (!node && create) { node = document.createElement(create); document.head.appendChild(node); }
      if (node) node.setAttribute(attr, value);
    };
    setMeta('meta[name="description"]', 'content', metaDescription, 'meta');
    setMeta('meta[name="robots"]', 'content', noindex ? 'noindex,nofollow' : 'index,follow,max-image-preview:large', 'meta');
    setMeta('meta[property="og:title"]', 'content', fullTitle, 'meta');
    setMeta('meta[property="og:description"]', 'content', metaDescription, 'meta');
    setMeta('meta[property="og:type"]', 'content', type, 'meta');
    setMeta('meta[property="og:url"]', 'content', canonicalUrl, 'meta');
    setMeta('meta[property="og:image"]', 'content', image || defaultImage, 'meta');
    setMeta('meta[name="twitter:card"]', 'content', image || defaultImage ? 'summary_large_image' : 'summary', 'meta');
    setMeta('meta[name="twitter:title"]', 'content', fullTitle, 'meta');
    setMeta('meta[name="twitter:description"]', 'content', metaDescription, 'meta');
    setMeta('meta[name="twitter:image"]', 'content', image || defaultImage, 'meta');
    let link = document.head.querySelector('link[rel="canonical"]');
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); }
    link.href = canonicalUrl;
    let ld = document.getElementById('page-jsonld');
    if (ld) ld.remove();
    if (jsonLd) { ld = document.createElement('script'); ld.id = 'page-jsonld'; ld.type = 'application/ld+json'; ld.text = JSON.stringify(jsonLd); document.head.appendChild(ld); }
  }, [title, description, image, canonical, type, noindex, jsonLd, defaultTitle, defaultDescription, defaultImage]);
  return null;
}
