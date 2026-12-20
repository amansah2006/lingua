import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractReadableTextFromHtml,
  isBlockedIpAddress,
  normalizeWebsiteUrl,
} from './urlSecurity';

test('normalizeWebsiteUrl accepts valid http/https links and bare domains', () => {
  const httpsRes = normalizeWebsiteUrl('https://example.com/news/post');
  assert.equal(httpsRes.error, null);
  assert.equal(httpsRes.url?.hostname, 'example.com');

  const bareRes = normalizeWebsiteUrl('wikipedia.org/wiki/Tokyo');
  assert.equal(bareRes.error, null);
  assert.equal(bareRes.url?.href, 'https://wikipedia.org/wiki/Tokyo');
});

test('normalizeWebsiteUrl rejects unsafe schemes, credentials, and local hosts', () => {
  assert.ok(normalizeWebsiteUrl('').error);
  assert.ok(normalizeWebsiteUrl('javascript:alert(1)').error);
  assert.ok(normalizeWebsiteUrl('file:///etc/passwd').error);
  assert.ok(normalizeWebsiteUrl('http://user:pass@example.com').error);
  assert.ok(normalizeWebsiteUrl('http://localhost:3000/api/health').error);
  assert.ok(normalizeWebsiteUrl('http://127.0.0.1/secret').error);
  assert.ok(normalizeWebsiteUrl('http://169.254.169.254/latest/meta-data/').error);
  assert.ok(normalizeWebsiteUrl('http://metadata.google.internal').error);
  assert.ok(normalizeWebsiteUrl('http://[::1]/').error);
  assert.ok(normalizeWebsiteUrl('http://192.168.1.5/admin').error);
});

test('isBlockedIpAddress blocks private, loopback, metadata, and mapped IPv6 addresses', () => {
  assert.equal(isBlockedIpAddress('127.0.0.1'), true);
  assert.equal(isBlockedIpAddress('10.0.0.42'), true);
  assert.equal(isBlockedIpAddress('172.16.5.1'), true);
  assert.equal(isBlockedIpAddress('172.31.255.254'), true);
  assert.equal(isBlockedIpAddress('192.168.0.1'), true);
  assert.equal(isBlockedIpAddress('169.254.169.254'), true);
  assert.equal(isBlockedIpAddress('100.64.0.1'), true);
  assert.equal(isBlockedIpAddress('::1'), true);
  assert.equal(isBlockedIpAddress('fc00::1'), true);
  assert.equal(isBlockedIpAddress('fe80::1'), true);
  assert.equal(isBlockedIpAddress('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedIpAddress('::ffff:7f00:1'), true);

  // Public IPs allowed
  assert.equal(isBlockedIpAddress('93.184.216.34'), false);
  assert.equal(isBlockedIpAddress('8.8.8.8'), false);
  assert.equal(isBlockedIpAddress('2606:2800:220:1:248:1893:25c8:1946'), false);
});

test('extractReadableTextFromHtml extracts article prose and title while stripping scripts and nav', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Tokyo Transit Report</title>
        <meta name="description" content="Summary of electric transit expansion." />
        <script>window.secret = "ignore me";</script>
        <style>body { color: red; }</style>
      </head>
      <body>
        <nav>Home | About | Login</nav>
        <article>
          <h1>Next-Generation Transit</h1>
          <p>${'Electric autonomous shuttles are connecting waterfront districts across Tokyo Bay with renewable energy charging hubs and multilingual audio guidance for commuters. '.repeat(3)}</p>
        </article>
        <footer>Copyright 2026</footer>
      </body>
    </html>
  `;
  const result = extractReadableTextFromHtml(html);
  assert.equal(result.title, 'Tokyo Transit Report');
  assert.ok(result.text.includes('Summary of electric transit expansion.'));
  assert.ok(result.text.includes('Electric autonomous shuttles'));
  assert.equal(result.text.includes('window.secret'), false);
  assert.equal(result.text.includes('Home | About'), false);
});

test('extractWebScrapeData extracts metadata, headings, safe links, tables, and images', async () => {
  const { extractWebScrapeData } = await import('./urlSecurity');
  const html = `
    <!doctype html>
    <html lang="en">
      <head>
        <title>Global Energy Brief</title>
        <meta name="description" content="Clean power adoption stats for 2026." />
        <meta name="author" content="Research Desk" />
        <link rel="canonical" href="/reports/energy-2026" />
      </head>
      <body>
        <main>
          <h1>Global Energy Brief</h1>
          <h2>Solar Growth</h2>
          <p>${'Renewable grid storage expanded steadily across multiple continents with lower battery costs and stronger policy support throughout the year. '.repeat(3)}</p>
          <a href="/methodology">Methodology</a>
          <a href="https://iea.org/data">IEA Data</a>
          <a href="javascript:alert(1)">Unsafe Link</a>
          <img src="/chart.png" alt="Solar growth chart" />
          <table>
            <caption>Regional Capacity</caption>
            <tr><th>Region</th><th>GW</th></tr>
            <tr><td>Asia</td><td>420</td></tr>
          </table>
        </main>
      </body>
    </html>
  `;
  const scraped = extractWebScrapeData(html, 'https://example.org/reports/energy-2026');
  assert.equal(scraped.title, 'Global Energy Brief');
  assert.equal(scraped.description, 'Clean power adoption stats for 2026.');
  assert.equal(scraped.author, 'Research Desk');
  assert.equal(scraped.lang, 'en');
  assert.equal(scraped.canonicalUrl, 'https://example.org/reports/energy-2026');
  assert.equal(scraped.headings.length, 2);
  assert.equal(scraped.links.length, 2); // javascript: stripped!
  assert.equal(scraped.links[0].isExternal, false);
  assert.equal(scraped.links[1].isExternal, true);
  assert.equal(scraped.images.length, 1);
  assert.equal(scraped.tables.length, 1);
  assert.equal(scraped.tables[0].caption, 'Regional Capacity');
  assert.deepEqual(scraped.tables[0].headers, ['Region', 'GW']);
  assert.deepEqual(scraped.tables[0].rows, [['Asia', '420']]);
});
