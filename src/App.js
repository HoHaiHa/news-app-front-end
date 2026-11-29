import { useCallback, useEffect, useRef, useState } from 'react';
import { api, refreshSession } from './api';
import Seo from './Seo';
import InformationPage, { informationPageFor, informationPageLabels } from './InformationPages';
import './App.css';

const mainLinks = [['Tin mới nhất', '/tin-moi-nhat'], ['Ảnh', '/anh'], ['Video', '/video'], ['Podcast', '/podcast'], ['Chủ đề', '/chuyen-muc'], ['MyVNE', '/myvne']];
const dateLabel = (value) => value ? new Date(value).toLocaleString(typeof window !== 'undefined' && /^\/us(?:\/|$)/i.test(window.location.pathname) ? 'en' : 'vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : (typeof window !== 'undefined' && /^\/us(?:\/|$)/i.test(window.location.pathname) ? 'Recently updated' : 'Vừa cập nhật');
const slugify = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const hrefFor = (story) => `/${story.categorySlug || story.category?.slug || 'tin-tuc'}/${story.slug}`;
const categoryHighlightsFor = (data, categories) => {
  if (Array.isArray(data?.categoryHighlights)) return data.categoryHighlights;
  const storiesById = new Map([...(data?.featured || []), ...(data?.latest || []), ...(data?.popular || [])].map(story => [story.id, story]));
  const stories = [...storiesById.values()];
  return categories.map(category => ({
    category,
    story: stories.filter(item => item.categorySlug === category.slug)
      .sort((a, b) => Number(b.featured) - Number(a.featured) || new Date(b.publishedAt) - new Date(a.publishedAt))[0] || null,
  }));
};
const mediaPaths = { PHOTO: '/anh', VIDEO: '/video', PODCAST: '/podcast' };
const mediaLabels = { PHOTO: 'Ảnh', VIDEO: 'Video', PODCAST: 'Podcast' };

const editorTags = new Set(['p', 'div', 'br', 'strong', 'b', 'em', 'i', 'u', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'figure', 'figcaption', 'img', 'font', 'span']);
function sanitizeArticleHtml(html) {
  const parsed = new DOMParser().parseFromString(html || '', 'text/html');
  const sanitizeNode = node => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.nodeValue || '');
    if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
    const tag = node.tagName.toLowerCase();
    if (['script', 'style', 'iframe', 'object', 'embed', 'form'].includes(tag)) return document.createDocumentFragment();
    if (tag === 'img') {
      const source = node.getAttribute('src') || '';
      try { if (!['http:', 'https:'].includes(new URL(source, window.location.origin).protocol)) return document.createDocumentFragment(); }
      catch { return document.createDocumentFragment(); }
      const image = document.createElement('img');
      image.src = source;
      image.alt = node.getAttribute('alt') || '';
      image.loading = 'lazy';
      return image;
    }
    const children = [...node.childNodes].map(sanitizeNode);
    if (!editorTags.has(tag)) {
      const fragment = document.createDocumentFragment();
      children.forEach(child => fragment.appendChild(child));
      return fragment;
    }
    const clean = document.createElement(tag === 'div' ? 'p' : tag);
    if (tag === 'font') {
      const color = node.getAttribute('color') || '';
      const size = node.getAttribute('size') || '';
      if (/^#[\da-f]{3,8}$/i.test(color) || /^rgba?\(\s*[\d.%\s,]+\)$/i.test(color)) clean.setAttribute('color', color);
      if (/^[1-7]$/.test(size)) clean.setAttribute('size', size);
    }
    if (tag === 'span') {
      const color = node.style.color.trim();
      const fontSize = node.style.fontSize.trim();
      const fontWeight = node.style.fontWeight.trim();
      const fontStyle = node.style.fontStyle.trim();
      const textDecoration = node.style.textDecoration.trim();
      if (/^#[\da-f]{3,8}$/i.test(color) || /^rgba?\(\s*[\d.%\s,]+\)$/i.test(color)) clean.style.color = color;
      if (/^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/i.test(fontSize)) clean.style.fontSize = fontSize;
      if (/^(?:bold|[1-9]00)$/i.test(fontWeight)) clean.style.fontWeight = fontWeight;
      if (/^(?:italic|oblique)$/i.test(fontStyle)) clean.style.fontStyle = fontStyle;
      if (/^(?:underline|line-through|overline|none)$/i.test(textDecoration)) clean.style.textDecoration = textDecoration;
    }
    children.forEach(child => clean.appendChild(child));
    return clean;
  };
  const output = document.createElement('div');
  [...parsed.body.childNodes].map(sanitizeNode).forEach(node => output.appendChild(node));
  return output.innerHTML;
}
function editorHtmlFromContent(content) {
  if (/<(?:p|div|br|strong|b|em|i|u|h[23]|ul|ol|li|blockquote|figure|img|font|span)\b/i.test(content || '')) return sanitizeArticleHtml(content);
  return (content || '').split(/\n\s*\n/).filter(Boolean).map(paragraph => `<p>${paragraph.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</p>`).join('');
}
function articleHtmlFromContent(content, excerpt) {
  if (/<(?:p|div|br|strong|b|em|i|u|h[23]|ul|ol|li|blockquote|figure|img|font|span)\b/i.test(content || '')) return sanitizeArticleHtml(content);
  const paragraphs = (content || excerpt || '').split(/\n\s*\n/).filter(Boolean);
  const remaining = paragraphs[0] === excerpt ? paragraphs.slice(1) : paragraphs;
  return `<p class="article-lead">${(excerpt || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>${remaining.map(paragraph => `<p>${paragraph.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</p>`).join('')}`;
}

function currentCountryCode() { return window.location.pathname.match(/^\/(vn|us)(?:\/|$)/i)?.[1]?.toUpperCase() || 'VN'; }
function localeHref(to) {
  if (typeof to !== 'string' || !to.startsWith('/') || to.startsWith('//') || to.startsWith('/admin')) return to;
  if (/^\/(vn|us)(?:\/|$)/i.test(to)) return to;
  const country = window.location.pathname.match(/^\/(vn|us)(?:\/|$)/i)?.[1]?.toLowerCase() || 'vn';
  return `/${country}${to === '/' ? '' : to}`;
}
function Link({ to, children, className = '', ...props }) { return <a className={className} href={localeHref(to)} {...props}>{children}</a>; }
function BrandLogo({ to = '/', suffix = '' }) {
  return <Link to={to} className={`brand${suffix ? ' brand-with-suffix' : ''}`} aria-label={`Newsora${suffix ? ` ${suffix}` : ''} logo`}>
    <svg className="brand-symbol" viewBox="0 0 42 36" aria-hidden="true" focusable="false">
      <rect width="42" height="36" rx="9" fill="#a82028" />
      <path d="M8.5 27V9h4.6l10.7 11.4V9h4.8v18H24L13.3 15.6V27z" fill="#fff" />
      <circle cx="35" cy="6.5" r="3.2" fill="#27c46b" stroke="#fff" strokeWidth="1.5" />
    </svg>
    <span className="brand-wordmark">NEWSORA</span>{suffix && <span className="brand-suffix">{suffix}</span>}
  </Link>;
}
function AdSlot({ placement, label = 'Vị trí quảng cáo' }) {
  return <div className={`ad-slot ad-slot-${placement}`} data-ad-placement={placement} aria-label={label}><span>{label}</span></div>;
}
function Image({ src, alt = '', className = '', priority = false }) { return src ? <img className={className} src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'} decoding="async" /> : <div className={`image-placeholder ${className}`} />; }
function Header({ categories = [], countryCode = 'VN' }) {
  const [query, setQuery] = useState('');
  const english = countryCode === 'US';
  const linkLabels = english ? { 'Tin mới nhất': 'Latest', 'Ảnh': 'Photos', 'Video': 'Videos', 'Podcast': 'Podcasts', 'Chủ đề': 'Topics', 'MyVNE': 'My News' } : {};
  return <><div className="topline"><div className="container topline-inner"><span>{new Date().toLocaleDateString(english ? 'en' : 'vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}</span><span>{english ? 'Latest news, accurate and diverse' : 'Tin tức mới nhất, chính xác và đa chiều'}</span></div></div>
    <header className="site-header"><div className="container brand-row"><BrandLogo/><form className="search" action={localeHref('/tim-kiem')}><input name="q" value={query} onChange={event => setQuery(event.target.value)} placeholder={english ? 'Search news' : 'Tìm kiếm tin tức'}/><button aria-label={english ? 'Search' : 'Tìm kiếm'}>⌕</button></form><div className="brand-date">{english ? <>Latest news<br/>updated daily</> : <>Tin tức mới nhất<br/>cập nhật mỗi ngày</>}</div></div>
    <nav className="nav"><div className="container nav-inner"><Link to="/" className="home-icon" aria-label={english ? 'Home' : 'Trang chủ'} title={english ? 'Home' : 'Trang chủ'}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m3.5 10.7 8.5-7 8.5 7M5.8 9.6v10.1h12.4V9.6M9.5 19.7v-6.1h5v6.1"/></svg></Link>{[...categories].slice(0, 10).map(category => <Link key={category.id || category.slug} to={`/${category.slug}`}>{category.name}</Link>)}<div className="nav-more">{english ? 'More' : 'Thêm'}<div className="nav-dropdown">{mainLinks.map(([name, path]) => <Link key={path} to={path}>{linkLabels[name] || name}</Link>)}</div></div></div></nav></header></>;
}function Footer({ categories = [], countryCode = 'VN' }) {
  const english = countryCode === 'US';
  const labels = english ? {
    home: 'Home', photos: 'Photos', videos: 'Videos', podcasts: 'Podcasts', latest: 'Latest',
    sections: 'Sections', discover: 'Discover', newsroom: 'Newsroom', contact: 'Contact Newsora',
    partnerships: 'Partnerships', partnershipEnquiries: 'Partnership enquiries', social: 'Social channels',
    comingSoon: 'Coming soon', about: 'About Us', privacy: 'Privacy Policy', terms: 'Terms of Service',
    contactUs: 'Contact Us', tagline: 'Independent news and perspectives', updated: 'Updated daily with clarity and context.',
    copyright: 'All rights reserved.', mostRead: 'Most read', featured: 'Top stories', topics: 'Topics', saved: 'Saved stories',
  } : {
    home: 'Trang chủ', photos: 'Ảnh', videos: 'Video', podcasts: 'Podcast', latest: 'Mới nhất',
    sections: 'Chuyên mục', discover: 'Khám phá', newsroom: 'Tòa soạn', contact: 'Liên hệ Newsora',
    partnerships: 'Hợp tác', partnershipEnquiries: 'Trao đổi hợp tác', social: 'Kênh mạng xã hội',
    comingSoon: 'Đang cập nhật', about: 'Về Newsora', privacy: 'Chính sách quyền riêng tư', terms: 'Điều khoản sử dụng',
    contactUs: 'Liên hệ', tagline: 'Tin tức và góc nhìn đa chiều', updated: 'Cập nhật mỗi ngày với thông tin rõ ràng, đa chiều.',
    copyright: 'Bảo lưu mọi quyền.', mostRead: 'Đọc nhiều', featured: 'Tin nổi bật', topics: 'Chủ đề', saved: 'Bài đã lưu',
  };
  const featuredLinks = [
    [labels.home, '/'], [labels.photos, '/anh'], [labels.videos, '/video'],
    [labels.podcasts, '/podcast'], [labels.latest, '/tin-moi-nhat'],
  ];
  const discoveryLinks = [
    [labels.latest, '/tin-moi-nhat'], [labels.mostRead, '/tin-moi-nhat'],
    [labels.featured, '/'], [labels.topics, '/chuyen-muc'], [labels.saved, '/myvne'],
  ];
  return <footer className="site-footer"><div className="container">
    <nav className="footer-featured" aria-label={english ? 'Newsora sections' : 'Danh mục Newsora'}>
      {featuredLinks.map(([label, path]) => <Link key={`${label}-${path}`} to={path}>{label}</Link>)}
    </nav>
    <div className="footer-links">
      <BrandLogo/>
      <div className="footer-col"><b>{labels.sections}</b>{categories.slice(0, 6).map(category => <Link key={category.slug} to={`/${category.slug}`}>{category.name}</Link>)}</div>
      <div className="footer-col"><b>{labels.discover}</b>{categories.slice(6).map(category => <Link key={category.slug} to={`/${category.slug}`}>{category.name}</Link>)}{discoveryLinks.map(([label, path]) => <Link key={`${label}-${path}`} to={path}>{label}</Link>)}</div>
      <div className="footer-col"><b>{labels.newsroom}</b><Link to={english ? '/us/contact-us' : '/lien-he'}>{labels.contact}</Link><a href="mailto:newsora.dn@gmail.com">newsora.dn@gmail.com</a><b>{labels.partnerships}</b><a href="mailto:newsora.dn@gmail.com">{labels.partnershipEnquiries}</a></div>
      <div className="footer-col"><b>{labels.social}</b><span>{labels.comingSoon}</span></div>
    </div>
    <div className="footer-bottom">
      <nav className="footer-policy-links" aria-label={english ? 'Policies' : 'Chính sách'}>
        <Link to={english ? '/us/about-us' : '/ve-chung-toi'}>{labels.about}</Link>
        <Link to={english ? '/us/privacy-policy' : '/chinh-sach-bao-mat'}>{labels.privacy}</Link>
        <Link to={english ? '/us/terms-of-service' : '/dieu-khoan-su-dung'}>{labels.terms}</Link>
        <Link to={english ? '/us/contact-us' : '/lien-he'}>{labels.contactUs}</Link>
      </nav>
      <p><strong>Newsora — {labels.tagline}</strong><br/>{labels.updated}<br/>© 2026 Newsora. {labels.copyright}</p>
    </div>
  </div></footer>;
}  function Shell({ categories, countryCode = 'VN', children }) { const english = countryCode === 'US'; return <div className="public-shell"><aside className="public-ad-rail public-ad-rail-left"><AdSlot placement="rail" label={english ? 'Advertisement' : 'Quảng cáo'}/></aside><div className="public-column"><Header categories={categories} countryCode={countryCode}/><div className="public-ad-top"><AdSlot placement="top" label={english ? 'Advertisement' : 'Vị trí quảng cáo đầu trang'}/></div>{children}<Footer categories={categories} countryCode={countryCode}/></div><aside className="public-ad-rail public-ad-rail-right"><AdSlot placement="rail" label={english ? 'Advertisement' : 'Quảng cáo'}/></aside></div>; }
function StoryCard({ story, compact = false, priority = false }) { return <article className={`story-card ${compact ? 'compact' : ''}`}><Link to={hrefFor(story)} className="story-image"><Image src={story.coverImage} alt={story.imageAlt || story.title} priority={priority}/></Link><div><div className="story-meta"><Link to={`/${story.categorySlug}`}>{story.categoryName}</Link><span>{dateLabel(story.publishedAt)}</span></div><h3><Link to={hrefFor(story)}>{story.title}</Link></h3><p>{story.excerpt}</p></div></article>; }
function StoryGrid({ items = [], empty = 'Chưa có nội dung phù hợp.', priorityFirst = false }) { return items.length ? <div className="story-list">{items.map((item, index) => <StoryCard key={item.id || item.slug} story={item} priority={priorityFirst && index === 0}/>)}</div> : <div className="empty">{empty}</div>; }
function PageTitle({ eyebrow, children, note }) { return <div className="page-heading"><div><span>{eyebrow}</span><h1>{children}</h1></div>{note && <p>{note}</p>}</div>; }
function Loading() { return <main className="container loading"><span className="spinner"/>Đang tải nội dung…</main>; }
function ErrorBox({ error, retry }) { return <div className="error-box"><strong>Không tải được dữ liệu</strong><p>{error}</p>{retry && <button className="button" onClick={retry}>Thử lại</button>}<small>Kiểm tra backend tại http://localhost:8080</small></div>; }
function CountryBadges({ codes = [] }) { const labels = { VN: 'Việt Nam', US: 'United States' }; return <div className="country-badges">{codes.length ? codes.map(code => <span key={code} className={`country-badge country-badge-${code.toLowerCase()}`}>{code === 'VN' ? '🇻🇳' : '🇺🇸'} {labels[code] || code}</span>) : <span className="country-badge-empty">Chưa gán quốc gia</span>}</div>; }
function HomePage({ data, categories }) {
  const english = currentCountryCode() === 'US';
  const lead = data?.lead;
  return <main className="container public-main"><section className="hero-grid">{lead && <article className="lead-story"><Link to={hrefFor(lead)}><Image src={lead.coverImage} alt={lead.imageAlt || lead.title} priority/></Link><div className="lead-copy"><Link className="eyebrow" to={`/${lead.categorySlug}`}>{lead.categoryName}</Link><h1><Link to={hrefFor(lead)}>{lead.title}</Link></h1><p>{lead.excerpt}</p></div></article>}<aside className="headline-rail"><div className="section-title"><h2>{english ? 'Latest news' : 'Tin mới nhất'}</h2><Link to="/tin-moi-nhat">{english ? 'See all →' : 'Xem tất cả →'}</Link></div>{(data?.latest || []).slice(0, 5).map((story, index) => <StoryCard compact key={story.id} story={story} priority={index === 0}/>)}</aside></section>
    <section className="content-section"><div className="section-title"><h2>{english ? 'Top stories' : 'Tin nổi bật'}</h2><span>{english ? 'Stories worth your attention' : 'Những câu chuyện đáng chú ý'}</span></div><div className="featured-grid">{(data?.featured || []).slice(0, 3).map(story => <StoryCard key={story.id} story={story}/>)}</div></section>
    <section className="content-section"><div className="section-title"><h2>{english ? 'Explore sections' : 'Khám phá chuyên mục'}</h2><Link to="/chuyen-muc">{english ? 'All sections →' : 'Tất cả chuyên mục →'}</Link></div><div className="category-highlights">{categoryHighlightsFor(data, categories).map(({category, story}) => <article className="category-highlight" key={category.id}><div className="category-highlight-image">{story ? <Link to={hrefFor(story)}><Image src={story.coverImage} alt={story.imageAlt || story.title}/></Link> : <span className="category-highlight-empty">{category.name}</span>}</div><div className="category-highlight-copy"><Link className="category-highlight-name" to={`/${category.slug}`}>{category.name}</Link>{story ? <><h3><Link to={hrefFor(story)}>{story.title}</Link></h3><p>{story.excerpt}</p></> : <p className="category-highlight-pending">{english ? 'No stories in this section yet.' : 'Chuyên mục đang cập nhật nội dung.'}</p>}</div></article>)}</div></section>
    <section className="content-section"><div className="section-title"><h2>{english ? 'Most read' : 'Đọc nhiều'}</h2></div><StoryGrid items={data?.popular || []} empty={english ? 'No articles are available yet.' : 'Chưa có nội dung phù hợp.'}/></section></main>;
}function ListingPage({ title, eyebrow, items, note }) { const english = currentCountryCode() === 'US'; return <main className="container public-main"><PageTitle eyebrow={eyebrow}>{title}</PageTitle>{note && <p className="listing-note">{note}</p>}<StoryGrid items={items} priorityFirst empty={english ? 'No articles found yet.' : 'Chưa có nội dung phù hợp.'}/></main>; }
function ArticlePage({ article, onRetry }) {
  const english = currentCountryCode() === 'US';
  const [saved, setSaved] = useState(() => (JSON.parse(localStorage.getItem('vnexpress-saved') || '[]')).includes(article.id));
  const toggleSaved = () => { const previous = JSON.parse(localStorage.getItem('vnexpress-saved') || '[]'); const next = previous.includes(article.id) ? previous.filter(id => id !== article.id) : [...previous, article.id]; localStorage.setItem('vnexpress-saved', JSON.stringify(next)); setSaved(!saved); };
  const share = async () => { try { if (navigator.share) await navigator.share({title: article.title, url: window.location.href}); else { await navigator.clipboard.writeText(window.location.href); alert(english ? 'Article link copied.' : 'Đã sao chép liên kết bài viết.'); } } catch {} };
  const contentHtml = articleHtmlFromContent(article.content, article.excerpt);
  const ld = {'@context': 'https://schema.org', '@type': 'NewsArticle', headline: article.title, description: article.seoDescription || article.excerpt, image: [article.coverImage], datePublished: article.publishedAt, dateModified: article.updatedAt, author: {'@type': 'Person', name: article.author}, publisher: {'@type': 'Organization', name: 'Newsora'}};
  return <main className="container article-layout"><Seo title={article.seoTitle || article.title} description={article.seoDescription || article.excerpt} image={article.coverImage} type="article" jsonLd={ld}/><article className="article-main"><div className="breadcrumb"><Link to="/">{english ? 'Home' : 'Trang chủ'}</Link> / <Link to={`/${article.category.slug}`}>{article.category.name}</Link></div><Link className="eyebrow" to={`/${article.category.slug}`}>{article.category.name}</Link><h1>{article.title}</h1><p className="article-excerpt">{article.excerpt}</p><div className="article-byline"><span>{article.author}</span><time>{dateLabel(article.publishedAt)}</time><span>{article.viewCount?.toLocaleString(english ? 'en' : 'vi-VN')} {english ? 'views' : 'lượt xem'}</span></div><div className="article-actions"><button onClick={share}>↗ {english ? 'Share' : 'Chia sẻ'}</button><button onClick={toggleSaved}>{saved ? `♥ ${english ? 'Saved' : 'Đã lưu'}` : `♡ ${english ? 'Save' : 'Lưu bài'}`}</button><button onClick={() => window.print()}>▤ {english ? 'Print' : 'In bài'}</button></div><figure className="article-cover"><Image src={article.coverImage} alt={article.imageAlt || article.title} priority/><figcaption>{article.imageAlt}</figcaption></figure><div className="article-content" dangerouslySetInnerHTML={{__html: contentHtml}}/><div className="article-topics">{article.topics?.map(topic => <Link key={topic} to={`/chuyen-muc?topic=${encodeURIComponent(topic)}`}>#{topic}</Link>)}</div><div className="author-card"><b>{article.author}</b><span>{english ? 'Author · Newsora Editorial Team' : 'Tác giả · Ban biên tập Newsora'}</span></div></article><aside className="article-aside"><div className="section-title"><h2>{english ? 'Related stories' : 'Tin liên quan'}</h2></div>{(article.relatedArticles || []).map(item => <StoryCard key={item.id} story={item} compact/>)}</aside><section className="related-below"><div className="section-title"><h2>{english ? 'More in this section' : 'Cùng chuyên mục'}</h2></div><StoryGrid items={article.relatedArticles || []}/><Link className="related-more" to={`/${article.category.slug}`}>{english ? 'See more in this section →' : 'Xem thêm cùng chuyên mục →'}</Link></section></main>;
}function MediaCard({ item, priority = false }) { const base = mediaPaths[item.type] || '/anh'; return <article className="media-card"><Link to={`${base}/${item.slug}`}><Image src={item.imageUrl} alt={item.imageAlt || item.title} priority={priority}/><span className="play-badge">{item.type === 'PHOTO' ? '▧' : '▶'} {item.duration || ''}</span></Link><div className="story-meta"><span>{mediaLabels[item.type]}</span><span>{dateLabel(item.publishedAt)}</span></div><h3><Link to={`${base}/${item.slug}`}>{item.title}</Link></h3><p>{item.description}</p></article>; }
function MediaListing({ type, items }) { return <main className="container public-main"><PageTitle eyebrow="Đa phương tiện">{mediaLabels[type]}</PageTitle><div className="media-grid">{items.map((item, index) => <MediaCard key={item.id} item={item} priority={index === 0}/>)}</div></main>; }
function MediaDetail({ item }) { const [playing, setPlaying] = useState(false), [gallery, setGallery] = useState([]); useEffect(()=>{if(item.type==='PHOTO')api.get('/public/media/PHOTO?size=100').then(data=>setGallery(data.items)).catch(()=>{});},[item.type]); const index=gallery.findIndex(photo=>photo.slug===item.slug); const previous=gallery[index-1], next=gallery[index+1]; return <main className="container public-main media-detail"><div className="breadcrumb"><Link to={mediaPaths[item.type]}>{mediaLabels[item.type]}</Link> / {item.title}</div><PageTitle eyebrow={mediaLabels[item.type]}>{item.title}</PageTitle><div className="media-viewer">{item.type === 'VIDEO' && item.mediaUrl ? <video controls poster={item.imageUrl} src={item.mediaUrl}/> : item.type === 'PODCAST' ? <div className="podcast-cover"><Image src={item.imageUrl} alt={item.title}/><button className="button" onClick={() => { setPlaying(!playing); if (!playing && window.speechSynthesis) { const speech = new SpeechSynthesisUtterance(`${item.title}. ${item.description}`); speech.lang = 'vi-VN'; window.speechSynthesis.speak(speech); } else window.speechSynthesis?.cancel(); }}>{playing ? 'Dừng nghe' : '▶ Nghe thử'}</button></div> : <><Image src={item.imageUrl} alt={item.imageAlt || item.title}/><div className="gallery-controls">{previous ? <Link to={`/anh/${previous.slug}`}>← Ảnh trước</Link> : <span/>}<span>{index >= 0 ? `${index+1} / ${gallery.length}` : 'Bộ ảnh'}</span>{next ? <Link to={`/anh/${next.slug}`}>Ảnh tiếp →</Link> : <span/>}</div></>}</div><p className="media-description">{item.description}</p></main>; }
function CategoriesPage({ categories, topics, english = false }) { return <main className="container public-main"><PageTitle eyebrow={english ? 'Explore' : 'Khám phá'}>{english ? 'Sections & topics' : 'Chuyên mục & chủ đề'}</PageTitle><div className="category-grid">{categories.map(c => <Link key={c.id} to={`/${c.slug}`}><strong>{c.name}</strong><span>{c.articleCount} {english ? 'articles' : 'bài viết'} ↗</span></Link>)}</div><div className="section-title content-section"><h2>{english ? 'Featured topics' : 'Chủ đề nổi bật'}</h2></div><div className="topic-grid">{topics.map(t => <Link key={t.id} to={`/topic/${t.slug}`}><span>{english ? 'Topic' : 'Chủ đề'}</span><h3>{t.title}</h3><p>{t.description}</p><b>{t.articles?.length || 0} {english ? 'articles' : 'bài viết'} →</b></Link>)}</div></main>; }
function MyVnePage({ categories, latest }) { const [selected, setSelected] = useState(() => JSON.parse(localStorage.getItem('vnexpress-myvne-categories') || '[]')); const save = values => { setSelected(values); localStorage.setItem('vnexpress-myvne-categories', JSON.stringify(values)); }; const filtered = selected.length ? latest.filter(x => selected.includes(x.categorySlug)) : latest; return <main className="container public-main"><PageTitle eyebrow="Cá nhân hóa">MyVNE</PageTitle><p className="listing-note">Chọn các chuyên mục bạn muốn theo dõi. Lựa chọn được lưu trên thiết bị này.</p><div className="preference-chips">{categories.map(c => <button className={selected.includes(c.slug) ? 'selected' : ''} key={c.id} onClick={() => save(selected.includes(c.slug) ? selected.filter(s => s !== c.slug) : [...selected, c.slug])}>{selected.includes(c.slug) ? '✓ ' : '+ '}{c.name}</button>)}</div><div className="section-title content-section"><h2>Dòng tin của bạn</h2></div><StoryGrid items={filtered}/></main>; }

function AdminLogin() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await api.login(form); window.location.href = '/admin'; }
    catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };
  return <div className="login-page"><Seo title="Đăng nhập tòa soạn" noindex/><div className="login-card"><Link to="/" className="brand"><span>VN</span>EXPRESS</Link><p>HỆ THỐNG QUẢN TRỊ NỘI DUNG</p><h1>Đăng nhập</h1>{error && <div className="form-error">{error}</div>}<form onSubmit={submit}><label>Email<input type="email" autoComplete="username" required value={form.email} onChange={event => setForm({...form,email:event.target.value})}/></label><label>Mật khẩu<span className="login-password-control"><input type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={form.password} onChange={event => setForm({...form,password:event.target.value})}/><button type="button" className="password-toggle" aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={showPassword} onClick={() => setShowPassword(visible => !visible)}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{showPassword && <path d="m4 4 16 16"/>}</svg></button></span></label><button className="button primary" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập hệ thống'}</button></form><Link to="/">← Quay lại trang báo</Link></div></div>;
}
function ChangePasswordDialog({ onClose, onComplete }) {
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const submit = async event => {
    event.preventDefault();
    if (form.newPassword !== form.confirmPassword) { setError('Mật khẩu xác nhận không khớp.'); return; }
    setBusy(true); setError('');
    try { await api.post('/auth/password', { currentPassword: form.currentPassword, newPassword: form.newPassword }); setComplete(true); }
    catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  };
  return <div className="dialog-backdrop"><section className="action-dialog" role="dialog" aria-modal="true" aria-labelledby="password-dialog-title">
    <h2 id="password-dialog-title">Đổi mật khẩu</h2>
    {complete ? <><p>Mật khẩu đã được đổi. Hãy đăng nhập lại bằng mật khẩu mới.</p><div className="dialog-actions"><button type="button" className="button primary" onClick={onComplete}>Đăng nhập lại</button></div></> : <form className="dialog-form" onSubmit={submit}>
      {error && <div className="form-error" role="alert">{error}</div>}
      <label>Mật khẩu hiện tại<input type="password" autoComplete="current-password" minLength="12" maxLength="200" required value={form.currentPassword} onChange={event => setForm({...form,currentPassword:event.target.value})}/></label>
      <label>Mật khẩu mới<input type="password" autoComplete="new-password" minLength="12" maxLength="200" required value={form.newPassword} onChange={event => setForm({...form,newPassword:event.target.value})}/></label>
      <label>Nhập lại mật khẩu mới<input type="password" autoComplete="new-password" minLength="12" maxLength="200" required value={form.confirmPassword} onChange={event => setForm({...form,confirmPassword:event.target.value})}/></label>
      <div className="dialog-actions"><button type="button" className="button" onClick={onClose}>Hủy</button><button className="button primary" disabled={busy}>{busy ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}</button></div>
    </form>}
  </section></div>;
}
function AdminShell({ user, children }) {
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const links = [['Tổng quan','/admin'],['Bài viết','/admin/articles'],['Chuyên mục','/admin/categories'],['Chủ đề','/admin/topics'],['Thư viện media','/admin/media'],['Cài đặt & SEO','/admin/settings'],...(user?.role === 'ADMIN' ? [['Tài khoản','/admin/users'],['Nhật ký hoạt động','/admin/audit']] : [])];
  const logout = async () => { await api.logout(); window.location.href='/admin/login'; };
  return <div className="admin-shell"><aside className="admin-sidebar"><BrandLogo to="/admin" suffix="CMS"/><small>NEWSROOM MANAGEMENT</small><nav>{links.map(([label,path]) => <Link key={path} to={path} className={window.location.pathname === path ? 'active' : ''}>{label}</Link>)}</nav><div className="admin-profile"><b>{user?.fullName}</b><span>{user?.role === 'ADMIN' ? 'Quản trị viên' : 'Biên tập viên'}</span><button onClick={() => setPasswordDialogOpen(true)}>Đổi mật khẩu</button><button onClick={logout}>Đăng xuất</button><Link to="/">Mở trang báo ↗</Link></div></aside><section className="admin-workspace"><header className="admin-topbar"><span>Newsroom / Quản trị nội dung</span><span>{user?.email}</span></header>{children}</section>{passwordDialogOpen && <ChangePasswordDialog onClose={() => setPasswordDialogOpen(false)} onComplete={logout}/>}</div>;
}
function AdminPage({ user }) {
  const path = window.location.pathname;
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  const [categories, setCategories] = useState([]), [topics, setTopics] = useState([]), [pendingDelete, setPendingDelete] = useState(null);
  const reload = useCallback(async () => { setError(''); setData(null); try {
    if (path === '/admin') setData(await api.get('/admin/dashboard'));
    else if (path === '/admin/articles/new') { const [cats, tops] = await Promise.all([api.get('/admin/categories'), api.get('/admin/topics')]); setCategories(cats); setTopics(tops); setData({}); }
    else if (/^\/admin\/articles\/\d+$/.test(path)) { const [article, cats, tops] = await Promise.all([api.get(`/admin/articles/${path.split('/').pop()}`), api.get('/admin/categories'), api.get('/admin/topics')]); setCategories(cats); setTopics(tops); setData(article); }
    else if (path === '/admin/articles') { const [items, cats, tops] = await Promise.all([api.get('/admin/articles?size=100'), api.get('/admin/categories'), api.get('/admin/topics')]); setCategories(cats); setTopics(tops); setData(items); }
    else if (path === '/admin/categories') setData(await api.get('/admin/categories'));
    else if (path === '/admin/topics') { const [tops, items] = await Promise.all([api.get('/admin/topics'), api.get('/admin/articles?size=100')]); setTopics(items.items); setData(tops); }
    else if (path === '/admin/media') { const [items,cats] = await Promise.all([api.get('/admin/media?size=100'), api.get('/admin/categories')]); setData(items); setCategories(cats); }
    else if (path === '/admin/settings') setData(await api.get('/admin/settings'));
    else if (path === '/admin/users') setData(await api.get('/admin/users'));
    else if (path === '/admin/audit') setData(await api.get('/admin/audit?size=100'));
  } catch (e) { setError(e.message); } }, [path]);
  useEffect(() => { reload(); }, [reload]);
  const flash = message => { setNotice(message); setTimeout(() => setNotice(''), 3000); };
  const save = async (method, endpoint, body, message = 'Đã lưu thay đổi.') => { setBusy(true); setError(''); try { await api[method](endpoint, body); flash(message); await reload(); return true; } catch(e) { setError(e.message); return false; } finally { setBusy(false); } };
  const updateArticleStatus = async (id, status) => { setError(''); try { const updated = await api.patch(`/admin/articles/${id}/status`, { status }); setData(current => current && ({ ...current, items: current.items?.map(item => item.id === id ? updated : item) })); flash('Đã cập nhật trạng thái bài viết.'); return true; } catch(e) { setError(e.message); return false; } };
  const remove = (endpoint, name) => setPendingDelete({ endpoint, name });
  const confirmDelete = async () => { if (!pendingDelete) return; const { endpoint } = pendingDelete; setPendingDelete(null); await save('delete', endpoint, undefined, 'Đã xóa nội dung.'); };
  const titleMap = {'/admin':'Tổng quan','/admin/articles':'Quản lý bài viết','/admin/articles/new':'Tạo bài viết','/admin/categories':'Quản lý chuyên mục','/admin/topics':'Quản lý chủ đề','/admin/media':'Thư viện media','/admin/settings':'Cài đặt & SEO','/admin/users':'Tài khoản quản trị','/admin/audit':'Nhật ký hoạt động'};
  return <AdminShell user={user}><Seo title={titleMap[path] || 'Chỉnh sửa bài viết'} noindex/><div className="admin-content"><div className="admin-title"><div><span>NEWSROOM CMS</span><h1>{titleMap[path] || 'Chỉnh sửa bài viết'}</h1></div>{path === '/admin/articles' && <Link className="button primary" to="/admin/articles/new">＋ Viết bài mới</Link>}</div>{notice && <div className="form-success">{notice}</div>}{error && <div className="form-error">{error}</div>}{data === null && !error ? <Loading/> : null}
    {path === '/admin' && data && <><div className="stat-grid">{[['Bài đã xuất bản',data.publishedArticles],['Bản nháp',data.drafts],['Chuyên mục',data.categories],['Media',data.mediaItems],['Chủ đề',data.topics],['Tài khoản',data.users]].map(([label,value])=><div className="stat-card" key={label}><span>{label}</span><b>{value}</b></div>)}</div><div className="admin-panel"><div className="section-title"><h2>Bài viết cập nhật gần đây</h2><Link to="/admin/articles">Tất cả bài viết →</Link></div><AdminArticleTable items={data.recentArticles} onDelete={remove}/></div><div className="admin-panel"><div className="section-title"><h2>Bài được đọc nhiều</h2></div><AdminArticleTable items={data.popularArticles}/></div></>}
    {(path === '/admin/articles' || path === '/admin/articles/new' || /^\/admin\/articles\/\d+$/.test(path)) && data && <>{path === '/admin/articles' ? <div className="admin-panel"><div className="toolbar"><span>{data.totalElements} bài viết</span><select onChange={async e => setData(await api.get(`/admin/articles?size=100${e.target.value ? `&status=${e.target.value}` : ''}`))}><option value="">Tất cả trạng thái</option><option>DRAFT</option><option>PUBLISHED</option><option>ARCHIVED</option></select></div><AdminArticleTable items={data.items} onDelete={remove} onStatusChange={updateArticleStatus} edit/></div> : <ArticleEditor initial={path.includes('/new') ? null : data} categories={categories} topics={topics} busy={busy} onSave={body=>save(path.includes('/new')?'post':'put',path.includes('/new')?'/admin/articles':`/admin/articles/${data.id}`,body,'Đã lưu bài viết.')}/>}</>}
    {path === '/admin/categories' && data && <CategoryManager items={data} save={save} remove={remove}/>}
    {path === '/admin/topics' && data && <TopicManager items={data} articles={topics} save={save} remove={remove}/>}
    {path === '/admin/media' && data && <MediaManager items={data.items} categories={categories} save={save} remove={remove}/>}
    {path === '/admin/settings' && data && <SettingsEditor values={data} save={save}/>}
    {path === '/admin/users' && data && <UserManager items={data} save={save} remove={remove} currentEmail={user.email}/>}
    {path === '/admin/audit' && data && <div className="admin-panel table-wrap"><table><thead><tr><th>Thời gian</th><th>Tài khoản</th><th>Thao tác</th><th>Đối tượng</th><th>Chi tiết</th><th>IP</th></tr></thead><tbody>{data.items.map(row=><tr key={row.id}><td>{dateLabel(row.createdAt)}</td><td>{row.actorEmail}</td><td>{row.action}</td><td>{row.resourceType} #{row.resourceId}</td><td>{row.details}</td><td>{row.ipAddress}</td></tr>)}</tbody></table></div>}
    </div>{pendingDelete && <div className="dialog-backdrop"><section className="action-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-dialog-title"><h2 id="delete-dialog-title">Xác nhận xóa</h2><p>Bạn có chắc muốn xóa “{pendingDelete.name}”? Thao tác này không thể hoàn tác.</p><div className="dialog-actions"><button type="button" className="button" onClick={() => setPendingDelete(null)}>Hủy</button><button type="button" className="button danger" onClick={confirmDelete}>Xóa</button></div></section></div>}</AdminShell>;
}
function AdminArticleTable({ items = [], onDelete, onStatusChange, edit = false }) {
  const [selectedStatuses, setSelectedStatuses] = useState({});
  const [savingId, setSavingId] = useState(null);
  const statusLabels = { DRAFT: 'Bản nháp', PUBLISHED: 'Đã xuất bản', ARCHIVED: 'Lưu trữ' };
  const updateStatus = async row => {
    const status = selectedStatuses[row.id] || row.status;
    if (!onStatusChange || status === row.status || savingId !== null) return;
    setSavingId(row.id);
    try {
      if (await onStatusChange(row.id, status)) setSelectedStatuses(current => ({ ...current, [row.id]: status }));
    } finally { setSavingId(null); }
  };
  return <div className="table-wrap"><table><thead><tr><th>Bài viết</th><th>Chuyên mục</th><th>Quốc gia</th><th>{onStatusChange ? 'Trạng thái / cập nhật nhanh' : 'Trạng thái'}</th><th>Cập nhật</th><th></th></tr></thead><tbody>{items.map(row => {
    const selectedStatus = selectedStatuses[row.id] || row.status;
    return <tr key={row.id}><td><b>{row.title}</b><small>/{row.categorySlug}/{row.slug}</small></td><td>{row.categoryName}</td><td><CountryBadges codes={row.countryCodes || []}/></td><td><span className={`status ${row.status}`}>{statusLabels[row.status] || row.status}</span>{onStatusChange && <div className="status-editor"><select aria-label={`Trạng thái mới cho ${row.title}`} value={selectedStatus} onChange={event => setSelectedStatuses(current => ({ ...current, [row.id]: event.target.value }))}><option value="DRAFT">Bản nháp</option><option value="PUBLISHED">Đã xuất bản</option><option value="ARCHIVED">Lưu trữ</option></select><button type="button" disabled={selectedStatus === row.status || savingId !== null} onClick={() => updateStatus(row)}>{savingId === row.id ? 'Đang lưu…' : 'Cập nhật'}</button></div>}</td><td>{dateLabel(row.updatedAt || row.publishedAt)}</td><td className="row-actions">{edit && <Link to={`/admin/articles/${row.id}`}>Sửa</Link>}{onDelete && <button onClick={() => onDelete(`/admin/articles/${row.id}`, row.title)}>Xóa</button>}</td></tr>;
  })}</tbody></table></div>;
}
function CoverImageField({ value, onChange, label = "Ảnh đại diện" }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const upload = async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await api.uploadImage(file);
      onChange(uploaded.url);
    } catch (uploadError) {
      setError(uploadError.message || 'Không thể tải ảnh đại diện lên.');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };
  return <div className="cover-image-field">
    <div className="cover-image-control"><span>{label}</span><label className="cover-image-picker"><span>{uploading ? 'Đang tải ảnh…' : '＋ Chọn ảnh từ máy tính'}</span><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={upload} disabled={uploading}/></label></div>
    <small>Chọn ảnh PNG, JPEG, GIF hoặc WebP (tối đa 10 MB).</small>
    {uploading && <small role="status">Đang tải ảnh lên…</small>}
    {error && <div className="form-error" role="alert">{error}</div>}
    {value && <div className="cover-image-preview"><Image src={value} alt="Ảnh đại diện xem trước" className="preview-image"/><button type="button" className="button" onClick={() => onChange('')}>Gỡ ảnh</button></div>}
  </div>;
}

function RichTextEditor({ value, onChange }) {
  const editorRef = useRef(null);
  const fileInputRef = useRef(null);
  const savedRangeRef = useRef(null);
  const initializedRef = useRef(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [imageError, setImageError] = useState('');
  useEffect(() => {
    const editor = editorRef.current;
    if (editor && !initializedRef.current) {
      editor.innerHTML = editorHtmlFromContent(value);
      initializedRef.current = true;
    }
  }, [value]);
  const rememberSelection = () => {
    const selection = window.getSelection();
    if (selection?.rangeCount && editorRef.current?.contains(selection.anchorNode)) savedRangeRef.current = selection.getRangeAt(0).cloneRange();
  };
  const restoreSelection = () => {
    const editor = editorRef.current;
    if (!editor) return null;
    editor.focus();
    const selection = window.getSelection();
    if (savedRangeRef.current && editor.contains(savedRangeRef.current.commonAncestorContainer)) {
      selection?.removeAllRanges();
      selection?.addRange(savedRangeRef.current);
    }
    return selection;
  };
  const apply = (command, commandValue) => {
    restoreSelection();
    document.execCommand(command, false, commandValue);
    if (editorRef.current) { rememberSelection(); onChange(sanitizeArticleHtml(editorRef.current.innerHTML)); }
  };
  const tool = (label, command, commandValue, text) => <button type="button" className="editor-tool" title={label} aria-label={label} onMouseDown={event => event.preventDefault()} onClick={() => apply(command, commandValue)}>{text}</button>;
  const insertImage = async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    // Native prompt() is unsupported in this app's browser runtime. Use the
    // filename as a useful accessible default so choosing an image completes.
    const alt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
    setImageError('');
    setImageUploading(true);
    try {
      const uploaded = await api.uploadImage(file);
      const editor = editorRef.current;
      if (!editor) return;
      const selection = restoreSelection();
      const image = document.createElement('img');
      image.src = uploaded.url;
      image.alt = alt;
      const range = savedRangeRef.current && editor.contains(savedRangeRef.current.commonAncestorContainer)
        ? savedRangeRef.current : document.createRange();
      if (range.collapsed && !range.startContainer.parentNode?.isSameNode(editor) && !editor.contains(range.startContainer)) range.selectNodeContents(editor);
      range.deleteContents();
      range.insertNode(image);
      range.setStartAfter(image);
      range.collapse(true);
      selection?.removeAllRanges();
      selection?.addRange(range);
      savedRangeRef.current = range.cloneRange();
      onChange(sanitizeArticleHtml(editor.innerHTML));
    } catch (error) {
      setImageError(error.message || 'Không thể tải ảnh lên.');
    } finally {
      setImageUploading(false);
      event.target.value = '';
    }
  };
  return <div className="rich-editor"><div className="rich-editor-toolbar" aria-label="Công cụ định dạng nội dung">
    {tool('In đậm', 'bold', null, <b>B</b>)}{tool('In nghiêng', 'italic', null, <i>I</i>)}{tool('Gạch chân', 'underline', null, <u>U</u>)}
    <span className="editor-toolbar-divider"/>{tool('Tiêu đề lớn', 'formatBlock', 'h2', 'H2')}{tool('Tiêu đề nhỏ', 'formatBlock', 'h3', 'H3')}<select className="editor-size-select" aria-label="Cỡ chữ" title="Cỡ chữ" defaultValue="" onMouseDown={rememberSelection} onChange={event => { const size = event.target.value; if (size) apply('fontSize', size); event.target.value = ''; }}><option value="" disabled>Cỡ chữ</option><option value="1">Rất nhỏ · 12 px</option><option value="2">Nhỏ · 14 px</option><option value="3">Thường · 16 px</option><option value="4">Hơi lớn · 18 px</option><option value="5">Lớn · 22 px</option><option value="6">Rất lớn · 26 px</option><option value="7">Tiêu đề · 30 px</option></select>
    <span className="editor-toolbar-divider"/>{['#171717', '#b4232d', '#1769aa', '#187451'].map(color => <button key={color} type="button" className="editor-color" style={{'--editor-color':color}} aria-label={'Màu chữ ' + color} title={'Màu chữ ' + color} onMouseDown={event => event.preventDefault()} onClick={() => apply('foreColor', color)}/>)}
    <span className="editor-toolbar-divider"/>{tool('Danh sách chấm', 'insertUnorderedList', null, '• List')}{tool('Danh sách số', 'insertOrderedList', null, '1. List')}<button type="button" className="editor-tool" title="Chèn ảnh từ máy tính" aria-label="Chèn ảnh từ máy tính" disabled={imageUploading} onMouseDown={rememberSelection} onClick={() => fileInputRef.current?.click()}>{imageUploading ? 'Đang tải ảnh…' : '▧ Ảnh'}</button><input ref={fileInputRef} className="editor-file-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={insertImage}/>
  </div><div ref={editorRef} className="rich-editor-canvas" contentEditable role="textbox" aria-label="Nội dung bài viết" aria-multiline="true" onMouseUp={rememberSelection} onKeyUp={rememberSelection} onInput={event => { rememberSelection(); onChange(sanitizeArticleHtml(event.currentTarget.innerHTML)); }}/><small>Chọn đoạn chữ rồi bấm công cụ để định dạng. Có thể tải lên và chèn nhiều ảnh tại vị trí con trỏ.</small>{imageError && <small className="form-error" role="alert">{imageError}</small>}</div>;
}

function ArticleEditor({ initial, categories, topics, busy, onSave }) {
  const [form, setForm] = useState(() => initial ? {
    ...initial,
    categoryId: initial.category?.id || '',
    countryCodes: initial.countryCodes?.length ? initial.countryCodes : ['VN'],
    topicIds: topics.filter(topic => initial.topics?.includes(topic.title)).map(topic => topic.id),
  } : {
    title: '', slug: '', excerpt: '', content: '', coverImage: '', imageAlt: '', author: 'Ban biên tập',
    categoryId: categories[0]?.id || '', status: 'DRAFT', featured: false, seoTitle: '', seoDescription: '',
    seoKeywords: '', topicIds: [], countryCodes: ['VN'], englishTitle: '', englishSlug: '', englishExcerpt: '',
    englishContent: '', englishSeoTitle: '', englishSeoDescription: '', englishSeoKeywords: '',
  });
  useEffect(() => {
    if (!initial && categories.length && !form.categoryId) setForm(current => ({...current, categoryId: categories[0].id}));
    if (initial && topics.length && !form.topicIds.length) setForm(current => ({...current,
      topicIds: topics.filter(topic => initial.topics?.includes(topic.title)).map(topic => topic.id)}));
  }, [categories, topics, initial, form.categoryId, form.topicIds.length]);
  const field = (key, value) => setForm(current => ({...current, [key]: value}));
  const toggleCountry = code => field('countryCodes', form.countryCodes.includes(code)
    ? form.countryCodes.filter(country => country !== code) : [...form.countryCodes, code]);
  const availableCategories = categories.filter(category => form.countryCodes.every(country => category.countryCodes?.includes(country)));
  const availableTopics = topics.filter(topic => form.countryCodes.every(country => topic.countryCodes?.includes(country)));
  const selectedCategoryId = availableCategories.some(category => String(category.id) === String(form.categoryId))
    ? form.categoryId : (availableCategories[0]?.id || '');
  const [validationError, setValidationError] = useState('');
  const onSubmit = event => {
    event.preventDefault();
    const plainContent = (form.content || '').replace(/<[^>]*>/g, '').trim();
    const englishPlainContent = (form.englishContent || '').replace(/<[^>]*>/g, '').trim();
    if (!form.countryCodes.length) { setValidationError('Hãy chọn ít nhất một quốc gia.'); return; }
    if (!selectedCategoryId) { setValidationError('Không có chuyên mục phù hợp với quốc gia đã chọn.'); return; }
    if (!plainContent && !/<img\b/i.test(form.content || '')) { setValidationError('Vui lòng nhập nội dung bài viết.'); return; }
    if (form.countryCodes.includes('US') && form.status === 'PUBLISHED'
      && (!form.englishTitle?.trim() || !form.englishSlug?.trim() || !form.englishExcerpt?.trim()
        || (!englishPlainContent && !/<img\b/i.test(form.englishContent || '')))) {
      setValidationError('Bài đăng tại US cần đủ tiêu đề, slug, mô tả và nội dung tiếng Anh.'); return;
    }
    setValidationError('');
    onSave({...form, content: sanitizeArticleHtml(form.content), englishContent: sanitizeArticleHtml(form.englishContent || ''),
      categoryId: Number(selectedCategoryId), topicIds: form.topicIds.filter(id => availableTopics.some(topic => String(topic.id) === String(id))).map(Number)});
  };
  return <form className="admin-form" onSubmit={onSubmit}>
    <div className="form-main">
      {validationError && <div className="form-error" role="alert">{validationError}</div>}
      <section className="admin-panel country-target-panel"><h3>Quốc gia hiển thị</h3><div className="form-row">
        <label className="check-label"><input type="checkbox" checked={form.countryCodes.includes('VN')} onChange={() => toggleCountry('VN')}/> Việt Nam · Tiếng Việt</label>
        <label className="check-label"><input type="checkbox" checked={form.countryCodes.includes('US')} onChange={() => toggleCountry('US')}/> United States · English</label>
      </div><small>Một bài có thể được đăng tại cả hai quốc gia. Nếu chọn US, hãy nhập bản tiếng Anh bên dưới.</small></section>
      <label>Tiêu đề<input required maxLength="240" value={form.title} onChange={event => {field('title', event.target.value); if (!initial) field('slug', slugify(event.target.value));}}/></label>
      <label>Đường dẫn (slug)<input required value={form.slug} onChange={event => field('slug', event.target.value)}/></label>
      <label>Mô tả ngắn<textarea required rows="3" value={form.excerpt} onChange={event => field('excerpt', event.target.value)}/></label>
      <div className="editor-field"><span>Nội dung tiếng Việt</span><RichTextEditor value={form.content} onChange={value => {field('content', value); setValidationError('');}}/></div>
      <details className="translation-panel" open={form.countryCodes.includes('US')}><summary>English version for United States</summary>
        <label>English title<input maxLength="240" value={form.englishTitle || ''} onChange={event => {field('englishTitle', event.target.value); if (!initial) field('englishSlug', slugify(event.target.value));}}/></label>
        <label>English URL slug<input value={form.englishSlug || ''} onChange={event => field('englishSlug', event.target.value)}/></label>
        <label>English summary<textarea rows="3" value={form.englishExcerpt || ''} onChange={event => field('englishExcerpt', event.target.value)}/></label>
        <div className="editor-field"><span>English article content</span><RichTextEditor value={form.englishContent || ''} onChange={value => {field('englishContent', value); setValidationError('');}}/></div>
        <label>English SEO title<input maxLength="240" value={form.englishSeoTitle || ''} onChange={event => field('englishSeoTitle', event.target.value)}/></label>
        <label>English SEO description<textarea maxLength="320" rows="3" value={form.englishSeoDescription || ''} onChange={event => field('englishSeoDescription', event.target.value)}/></label>
        <label>English SEO keywords<input value={form.englishSeoKeywords || ''} onChange={event => field('englishSeoKeywords', event.target.value)}/></label>
      </details>
      <CoverImageField value={form.coverImage || ''} onChange={url => field('coverImage', url)}/>
      <label>Mô tả ảnh<input value={form.imageAlt || ''} onChange={event => field('imageAlt', event.target.value)}/></label>
      <div className="form-row"><label>Tác giả<input required value={form.author} onChange={event => field('author', event.target.value)}/></label>
        <label>Chuyên mục<select value={selectedCategoryId} onChange={event => field('categoryId', event.target.value)}>{availableCategories.map(category => <option key={category.id} value={category.id}>{form.countryCodes.length === 1 && form.countryCodes[0] === 'US' ? (category.englishName || category.name) : `${category.name} / ${category.englishName || category.name}`}</option>)}</select></label></div>
      <div className="form-row"><label>Chủ đề<select multiple value={(form.topicIds || []).filter(id => availableTopics.some(topic => String(topic.id) === String(id))).map(String)} onChange={event => field('topicIds', [...event.target.selectedOptions].map(option => option.value))}>{availableTopics.map(topic => <option key={topic.id} value={topic.id}>{form.countryCodes.length === 1 && form.countryCodes[0] === 'US' ? (topic.englishTitle || topic.title) : `${topic.title} / ${topic.englishTitle || topic.title}`}</option>)}</select><small>Giữ Ctrl/Cmd để chọn nhiều chủ đề; danh sách theo các quốc gia đã chọn</small></label>
        <label className="check-label"><input type="checkbox" checked={Boolean(form.featured)} onChange={event => field('featured', event.target.checked)}/> Đưa vào tin nổi bật</label></div>
    </div>
    <aside className="form-side"><h3>Xuất bản</h3>
      <label>Trạng thái<select value={form.status || 'DRAFT'} onChange={event => field('status', event.target.value)}><option value="DRAFT">Bản nháp</option><option value="PUBLISHED">Xuất bản</option><option value="ARCHIVED">Lưu trữ</option></select></label>
      <button className="button primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu bài viết'}</button><hr/><h3>Tối ưu SEO</h3>
      <label>SEO title<input maxLength="240" value={form.seoTitle || ''} onChange={event => field('seoTitle', event.target.value)}/><small>{(form.seoTitle || '').length}/240</small></label>
      <label>SEO description<textarea maxLength="320" rows="4" value={form.seoDescription || ''} onChange={event => field('seoDescription', event.target.value)}/><small>{(form.seoDescription || '').length}/320</small></label>
      <label>Từ khóa<input value={form.seoKeywords || ''} onChange={event => field('seoKeywords', event.target.value)}/></label>
    </aside>
  </form>;
}function CountryScope({value=[],onChange,form,setForm}) {
  const toggle=code=>onChange(value.includes(code)?value.filter(item=>item!==code):[...value,code]);
  const titleKey=form.name!==undefined?'englishName':'englishTitle';
  return <><fieldset className="country-scope"><legend>Hiển thị tại quốc gia</legend><label className="check-label"><input type="checkbox" checked={value.includes('VN')} onChange={()=>toggle('VN')}/> Việt Nam</label><label className="check-label"><input type="checkbox" checked={value.includes('US')} onChange={()=>toggle('US')}/> United States</label></fieldset>
    <label>{form.name!==undefined?'English name':'English title'}<input required={value.includes('US')} value={form[titleKey] || ''} onChange={event=>setForm({...form,[titleKey]:event.target.value,englishSlug:form.englishSlug || slugify(event.target.value)})}/></label>
    <label>English slug<input required={value.includes('US')} value={form.englishSlug || ''} onChange={event=>setForm({...form,englishSlug:event.target.value})}/></label>
    <label>English description<textarea value={form.englishDescription || ''} onChange={event=>setForm({...form,englishDescription:event.target.value})}/></label></>;
}function CategoryManager({items,save,remove}) { const blank={name:'',slug:'',description:'',sortOrder:0,active:true,countryCodes:['VN','US']}; const [form,setForm]=useState(blank),[edit,setEdit]=useState(null); return <div className="manager-grid"><form className="admin-panel compact-form" onSubmit={e=>{e.preventDefault();save(edit?'put':'post',edit?`/admin/categories/${edit}`:'/admin/categories',{...form,sortOrder:Number(form.sortOrder)});setForm(blank);setEdit(null);}}><h2>{edit?'Sửa chuyên mục':'Thêm chuyên mục'}</h2><label>Tên<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value,slug:edit?form.slug:slugify(e.target.value)})}/></label><label>Slug<input required value={form.slug} onChange={e=>setForm({...form,slug:e.target.value})}/></label><label>Mô tả<textarea value={form.description || ''} onChange={e=>setForm({...form,description:e.target.value})}/></label><CountryScope value={form.countryCodes || []} onChange={countryCodes=>setForm({...form,countryCodes})} form={form} setForm={setForm}/><label>Thứ tự<input type="number" value={form.sortOrder} onChange={e=>setForm({...form,sortOrder:e.target.value})}/></label><label className="check-label"><input type="checkbox" checked={Boolean(form.active)} onChange={e=>setForm({...form,active:e.target.checked})}/> Đang hiển thị</label><button className="button primary">{edit?'Cập nhật':'Thêm chuyên mục'}</button></form><div className="admin-panel table-wrap"><table><thead><tr><th>Chuyên mục</th><th>Bài viết</th><th>Quốc gia</th><th>Hiển thị</th><th></th></tr></thead><tbody>{items.map(x=><tr key={x.id}><td><b>{x.name}</b><small>/{x.slug}</small></td><td>{x.articleCount}</td><td><CountryBadges codes={x.countryCodes || []}/></td><td>{x.active?'Đang bật':'Đã ẩn'}</td><td className="row-actions"><button onClick={()=>{setEdit(x.id);setForm(x)}}>Sửa</button><button onClick={()=>remove(`/admin/categories/${x.id}`,x.name)}>Xóa</button></td></tr>)}</tbody></table></div></div>; }
function TopicManager({items,articles,save,remove}) { const blank={title:'',slug:'',description:'',imageUrl:'',articleIds:[],active:true,countryCodes:['VN','US']}; const [form,setForm]=useState(blank),[edit,setEdit]=useState(null); return <div className="manager-grid"><form className="admin-panel compact-form" onSubmit={e=>{e.preventDefault();save(edit?'put':'post',edit?`/admin/topics/${edit}`:'/admin/topics',{...form,articleIds:form.articleIds.map(Number)});setForm(blank);setEdit(null);}}><h2>{edit?'Sửa chủ đề':'Tạo chủ đề'}</h2><label>Tên chủ đề<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value,slug:edit?form.slug:slugify(e.target.value)})}/></label><label>Slug<input required value={form.slug} onChange={e=>setForm({...form,slug:e.target.value})}/></label><label>Mô tả<textarea value={form.description || ''} onChange={e=>setForm({...form,description:e.target.value})}/></label><CountryScope value={form.countryCodes || []} onChange={countryCodes=>setForm({...form,countryCodes})} form={form} setForm={setForm}/><CoverImageField label="Ảnh bìa" value={form.imageUrl || ''} onChange={url=>setForm({...form,imageUrl:url})}/><label>Bài viết liên quan<select multiple value={(form.articleIds||[]).map(String)} onChange={e=>setForm({...form,articleIds:[...e.target.selectedOptions].map(o=>o.value)})}>{articles.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label><label className="check-label"><input type="checkbox" checked={Boolean(form.active)} onChange={e=>setForm({...form,active:e.target.checked})}/> Đang hiển thị</label><button className="button primary">Lưu chủ đề</button></form><div className="admin-panel table-wrap"><table><thead><tr><th>Chủ đề</th><th>Bài viết</th><th>Quốc gia</th><th>Hiển thị</th><th></th></tr></thead><tbody>{items.map(x=><tr key={x.id}><td><b>{x.title}</b><small>/{x.slug}</small></td><td>{x.articles?.length || 0}</td><td><CountryBadges codes={x.countryCodes || []}/></td><td>{x.active?'Đang bật':'Đã ẩn'}</td><td className="row-actions"><button onClick={()=>{setEdit(x.id);setForm({...x,articleIds:x.articles?.map(a=>a.id)||[]})}}>Sửa</button><button onClick={()=>remove(`/admin/topics/${x.id}`,x.title)}>Xóa</button></td></tr>)}</tbody></table></div></div>; }
function MediaManager({items=[],categories,save,remove}) { const blank={type:'PHOTO',title:'',slug:'',imageUrl:'',imageAlt:'',description:'',mediaUrl:'',duration:'',categoryId:'',status:'DRAFT',seoTitle:'',seoDescription:''}; const [form,setForm]=useState(blank),[edit,setEdit]=useState(null); return <div><form className="admin-panel media-form" onSubmit={e=>{e.preventDefault();save(edit?'put':'post',edit?`/admin/media/${edit}`:'/admin/media',{...form,categoryId:form.categoryId?Number(form.categoryId):null});setEdit(null);setForm(blank);}}><h2>{edit?'Sửa nội dung media':'Thêm ảnh, video hoặc podcast'}</h2><div className="form-row"><label>Loại<select value={form.type} onChange={e=>setForm({...form,type:e.target.value})}><option value="PHOTO">Ảnh</option><option value="VIDEO">Video</option><option value="PODCAST">Podcast</option></select></label><label>Trạng thái<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="DRAFT">Bản nháp</option><option value="PUBLISHED">Xuất bản</option><option value="ARCHIVED">Lưu trữ</option></select></label></div><div className="form-row"><label>Tiêu đề<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value,slug:edit?form.slug:slugify(e.target.value)})}/></label><label>Slug<input required value={form.slug} onChange={e=>setForm({...form,slug:e.target.value})}/></label></div><div className="form-row"><CoverImageField label="Ảnh bìa" value={form.imageUrl || ''} onChange={url=>setForm({...form,imageUrl:url})}/><label>Media URL<input value={form.mediaUrl || ''} onChange={e=>setForm({...form,mediaUrl:e.target.value})}/></label></div><div className="form-row"><label>Mô tả<textarea value={form.description || ''} onChange={e=>setForm({...form,description:e.target.value})}/></label><label>Chuyên mục<select value={form.categoryId || ''} onChange={e=>setForm({...form,categoryId:e.target.value})}><option value="">Không chọn</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><input placeholder="Thời lượng (vd. 03:20)" value={form.duration || ''} onChange={e=>setForm({...form,duration:e.target.value})}/></label></div><button className="button primary">Lưu nội dung</button></form><div className="admin-panel table-wrap"><table><thead><tr><th>Nội dung</th><th>Loại</th><th>Trạng thái</th><th></th></tr></thead><tbody>{items.map(x=><tr key={x.id}><td><b>{x.title}</b><small>/{x.slug}</small></td><td>{mediaLabels[x.type]}</td><td>{x.status}</td><td className="row-actions"><button onClick={()=>{setEdit(x.id);setForm({...x,categoryId:x.categoryId||''})}}>Sửa</button><button onClick={()=>remove(`/admin/media/${x.id}`,x.title)}>Xóa</button></td></tr>)}</tbody></table></div></div>; }
function SettingsEditor({values,save}) { const [form,setForm]=useState(values); useEffect(()=>setForm(values),[values]); const fields=[['site.name','Tên website'],['site.description','Mô tả website'],['seo.defaultTitle','SEO title mặc định'],['seo.defaultDescription','SEO description mặc định'],['seo.ogImage','Ảnh Open Graph mặc định']]; return <form className="admin-panel settings-form" onSubmit={e=>{e.preventDefault();save('put','/admin/settings',{values:form},'Đã cập nhật cấu hình và SEO.')}}><h2>Cấu hình website và SEO</h2><p>Các trường này dùng làm giá trị mặc định khi bài viết chưa khai báo metadata riêng.</p>{fields.map(([key,label])=><label key={key}>{label}{key.includes('description') ? <textarea rows="3" value={form[key]||''} onChange={e=>setForm({...form,[key]:e.target.value})}/> : <input value={form[key]||''} onChange={e=>setForm({...form,[key]:e.target.value})}/>}</label>)}<button className="button primary">Lưu cài đặt</button></form>; }
function UserManager({items,save,remove,currentEmail}) { const blank={email:'',fullName:'',password:'',role:'EDITOR',enabled:true}; const [form,setForm]=useState(blank),[edit,setEdit]=useState(null); return <div className="manager-grid"><form className="admin-panel compact-form" onSubmit={e=>{e.preventDefault();save(edit?'put':'post',edit?`/admin/users/${edit}`:'/admin/users',edit?{fullName:form.fullName,role:form.role,enabled:form.enabled}:form);setForm(blank);setEdit(null);}}><h2>{edit?'Sửa tài khoản':'Tạo tài khoản'}</h2>{!edit&&<label>Email<input required type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></label>}<label>Họ và tên<input required value={form.fullName} onChange={e=>setForm({...form,fullName:e.target.value})}/></label>{!edit&&<label>Mật khẩu tạm (ít nhất 12 ký tự)<input required minLength="12" type="password" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/></label>}<label>Vai trò<select value={form.role} onChange={e=>setForm({...form,role:e.target.value})}><option value="EDITOR">Biên tập viên</option><option value="ADMIN">Quản trị viên</option></select></label><label className="check-label"><input type="checkbox" checked={Boolean(form.enabled)} onChange={e=>setForm({...form,enabled:e.target.checked})}/> Tài khoản hoạt động</label><button className="button primary">{edit?'Cập nhật':'Tạo tài khoản'}</button></form><div className="admin-panel table-wrap"><table><thead><tr><th>Tài khoản</th><th>Vai trò</th><th>Trạng thái</th><th></th></tr></thead><tbody>{items.map(x=><tr key={x.id}><td><b>{x.fullName}</b><small>{x.email}</small></td><td>{x.role}</td><td>{x.enabled?'Đang hoạt động':'Đã khóa'}</td><td className="row-actions"><button onClick={()=>{setEdit(x.id);setForm({...x,password:''})}}>Sửa</button>{x.email!==currentEmail&&<button onClick={()=>remove(`/admin/users/${x.id}`,x.email)}>Xóa</button>}</td></tr>)}</tbody></table></div></div>; }

export default function App() {
  const locationPath = decodeURI(window.location.pathname);
  const localeMatch = locationPath.match(/^\/(vn|us)(?=\/|$)/i);
  const countryCode = localeMatch?.[1]?.toUpperCase() || 'VN';
  const path = locationPath.replace(/^\/(vn|us)(?=\/|$)/i, '') || '/';
  const infoPageKey = informationPageFor(path);
  const query = new URLSearchParams(window.location.search).get('q') || '';
  const english = countryCode === 'US';
  const countryParam = `country=${countryCode}`;
  const [categories, setCategories] = useState([]), [routeData, setRouteData] = useState(null), [loading, setLoading] = useState(true), [error, setError] = useState(''), [adminUser, setAdminUser] = useState(undefined), [topics, setTopics] = useState([]), [siteSeo, setSiteSeo] = useState({});
  const adminRoute = path.startsWith('/admin') && path !== '/admin/login';
  const unscopedPublicPath = !localeMatch && !locationPath.startsWith('/admin');
  useEffect(() => { document.documentElement.lang = english ? 'en' : 'vi'; }, [english]);
  useEffect(() => { if (unscopedPublicPath) return; let active = true; api.get(`/public/categories?${countryParam}`).then(value => active && setCategories(value)).catch(() => {}); return () => { active = false; }; }, [countryParam, unscopedPublicPath]);
  useEffect(() => { if (unscopedPublicPath) return; let active = true; api.get('/public/seo').then(value => active && setSiteSeo(value)).catch(() => {}); return () => { active = false; }; }, [unscopedPublicPath]);
  useEffect(() => { if (!adminRoute) return; refreshSession().then(async user => { if (!user) { window.location.href = '/admin/login'; return; } setAdminUser(user); }); }, [adminRoute]);
  useEffect(() => {
    if (unscopedPublicPath) return;
    if (infoPageKey) { setLoading(false); return; }
    if (path.startsWith('/admin')) { setLoading(false); return; }
    let active = true; setLoading(true); setError(''); setRouteData(null);
    const get = (promise, kind) => promise.then(data => { if (active) setRouteData({kind, data}); }).catch(value => { if (active) setError(value.message); }).finally(() => active && setLoading(false));
    if (path === '/') get(api.get(`/public/home?${countryParam}`), 'home');
    else if (path === '/tin-moi-nhat') get(api.get(`/public/articles?${countryParam}&size=50`), 'latest');
    else if (path === '/tim-kiem') get(api.get(`/public/articles?${countryParam}&q=${encodeURIComponent(query)}&size=50`), 'search');
    else if (path === '/chuyen-muc') Promise.all([api.get(`/public/categories?${countryParam}`), api.get(`/public/topics?${countryParam}`)]).then(([categoryData, topicData]) => { if (active) { setRouteData({kind: 'categories', data: categoryData}); setTopics(topicData); } }).catch(value => active && setError(value.message)).finally(() => active && setLoading(false));
    else if (path === '/myvne') Promise.all([api.get(`/public/articles?${countryParam}&size=100`), api.get(`/public/categories?${countryParam}`)]).then(([articleData, categoryData]) => { if (active) { setRouteData({kind: 'myvne', data: articleData.items}); setCategories(categoryData); } }).catch(value => active && setError(value.message)).finally(() => active && setLoading(false));
    else if (path === '/anh' || path === '/video' || path === '/podcast') { const type = path === '/anh' ? 'PHOTO' : path === '/video' ? 'VIDEO' : 'PODCAST'; get(api.get(`/public/media/${type}?size=100`), `media-${type}`); }
    else if (path.startsWith('/topic/')) get(api.get(`/public/topics/${encodeURIComponent(path.split('/')[2])}?${countryParam}`), 'topic');
    else if (/^\/(anh|video|podcast)\//.test(path)) { const [base, slug] = path.slice(1).split('/'); const type = base === 'anh' ? 'PHOTO' : base === 'video' ? 'VIDEO' : 'PODCAST'; get(api.get(`/public/media/${type}/${encodeURIComponent(slug)}`), 'media-detail'); }
    else if (path.split('/').filter(Boolean).length === 2) get(api.get(`/public/articles/${encodeURIComponent(path.split('/')[2])}?${countryParam}`), 'article');
    else if (path.split('/').filter(Boolean).length === 1) Promise.all([api.get(`/public/categories/${encodeURIComponent(path.slice(1))}?${countryParam}`), api.get(`/public/articles?${countryParam}&category=${encodeURIComponent(path.slice(1))}&size=50`)]).then(([categoryData, articleData]) => { if (active) setRouteData({kind: 'category', data: {category: categoryData, items: articleData.items}}); }).catch(value => active && setError(value.message)).finally(() => active && setLoading(false));
    else { setError(english ? 'Page not found.' : 'Không tìm thấy trang.'); setLoading(false); }
    return () => { active = false; };
  }, [path, query, countryParam, english, infoPageKey, unscopedPublicPath]);
  if (path === '/admin/login') return <AdminLogin/>;
  if (adminRoute) return adminUser === undefined ? <Loading/> : <AdminPage user={adminUser}/>;
  if (unscopedPublicPath) return null;
  if (infoPageKey) return <Shell categories={categories} countryCode={countryCode}><Seo title={informationPageLabels[infoPageKey][english ? 1 : 0]} description={english ? 'Newsora publication information, privacy practices, terms, and contact channels.' : 'Thông tin Newsora, chính sách quyền riêng tư, điều khoản sử dụng và kênh liên hệ.'}/><InformationPage pageKey={infoPageKey} english={english}/></Shell>;
  if (loading) return <><Shell categories={categories} countryCode={countryCode}><Loading/></Shell></>;
  if (error) return <Shell categories={categories} countryCode={countryCode}><main className="container public-main"><ErrorBox error={error} retry={() => window.location.reload()}/></main></Shell>;
  const kind = routeData?.kind, data = routeData?.data;
  let body = null, seoTitle, seoDescription;
  if (kind === 'home') { body = <HomePage data={data} categories={categories}/>; seoTitle = english ? 'Latest news and headlines | Newsora' : 'Tin tức 24h mới nhất, tin nhanh, tin nóng hàng ngày'; }
  else if (kind === 'latest' || kind === 'search') { const items = data.items; seoTitle = kind === 'latest' ? (english ? 'Latest news' : 'Tin mới nhất') : (english ? 'Search news' : 'Tìm kiếm tin tức'); body = <ListingPage eyebrow={kind === 'latest' ? (english ? 'Updated continuously' : 'Cập nhật liên tục') : (english ? 'Search results' : 'Kết quả tìm kiếm')} title={kind === 'latest' ? (english ? 'Latest news' : 'Tin mới nhất') : `${english ? 'Search' : 'Tìm kiếm'}: “${query}”`} items={items}/>; }
  else if (kind === 'category') { seoTitle = data.category.name; seoDescription = data.category.description; body = <ListingPage eyebrow={english ? 'Section' : 'Chuyên mục'} title={data.category.name} note={data.category.description} items={data.items}/>; }
  else if (kind === 'article') body = <ArticlePage article={data}/>;
  else if (kind?.startsWith('media-') && kind !== 'media-detail') { const type = kind.replace('media-', ''); seoTitle = mediaLabels[type]; body = <MediaListing type={type} items={data.items}/>; }
  else if (kind === 'media-detail') { seoTitle = data.seoTitle || data.title; body = <MediaDetail item={data}/>; }
  else if (kind === 'topic') { seoTitle = data.title; body = <ListingPage eyebrow={english ? 'Topic' : 'Chủ đề'} title={data.title} note={data.description} items={data.articles}/>; }
  else if (kind === 'categories') { body = <CategoriesPage categories={data} topics={topics} english={english}/>; seoTitle = english ? 'Sections and topics' : 'Chuyên mục và chủ đề'; }
  else if (kind === 'myvne') { body = <MyVnePage categories={categories} latest={data}/>; seoTitle = 'MyVNE'; }
  return <Shell categories={categories} countryCode={countryCode}>
    {kind !== 'article' && <Seo title={seoTitle} description={seoDescription} defaultTitle={siteSeo['seo.defaultTitle']} defaultDescription={siteSeo['seo.defaultDescription'] || siteSeo['site.description']} defaultImage={siteSeo['seo.ogImage']} jsonLd={kind === 'home' ? {'@context': 'https://schema.org', '@type': 'NewsMediaOrganization', name: siteSeo['site.name'] || 'Newsora', url: window.location.origin, description: siteSeo['site.description']} : undefined}/>}
    {body}
  </Shell>;
}
