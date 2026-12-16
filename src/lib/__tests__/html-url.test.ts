import { describe, expect, it } from 'vitest';
import { escHtml } from '../html';
import { isHttpUrl, withHttpsScheme } from '../url';

describe('escHtml', () => {
  it('escapes markup and both quote styles', () => {
    expect(escHtml(`<a href="x" title='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });
  it('renders null and undefined as empty, other values as text', () => {
    expect(escHtml(null)).toBe('');
    expect(escHtml(undefined)).toBe('');
    expect(escHtml(42)).toBe('42');
  });
});

describe('url helpers', () => {
  it('isHttpUrl accepts only http(s) strings', () => {
    expect(isHttpUrl('https://a.example')).toBe(true);
    expect(isHttpUrl('HTTP://a.example')).toBe(true);
    expect(isHttpUrl('a.example')).toBe(false);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl(undefined)).toBe(false);
  });
  it('withHttpsScheme trims, keeps http(s) and adds https:// to bare hosts', () => {
    expect(withHttpsScheme('  example.com/x ')).toBe('https://example.com/x');
    expect(withHttpsScheme('http://example.com')).toBe('http://example.com');
    expect(withHttpsScheme('   ')).toBe('');
  });
});
