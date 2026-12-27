# Chiranthan Realty blog — how to add a post

Content source of truth: `blog/posts.json` (one JSON entry per article:
slug, title, category, keywords, meta, date, readingTime, excerpt, sections[heading, html], faq, cta).

To add a future blog post:
1. Add one new entry to `blog/posts.json` (copy an existing entry, change slug/title/body).
2. Regenerate static pages + sitemap: `python3 ~/workspace/website/blog-build/build_blog.py`
   (edit the matching *_posts.py source too, or the generator will overwrite posts.json).
3. Push the changed files (blog index, new article folder, posts.json, sitemap.xml) to GitHub main; Netlify auto-deploys.
4. Verify https://chiranthanrealty.venthancs.com/blog/ and the new article URL return 200.

Static article HTML is generated from the JSON so Google can index full content;
the blog index also loads posts.json for search/filter data.
