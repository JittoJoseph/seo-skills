// ShopSEO: the Shopify app made by the same team as SEO Skills. The audit is
// a one-off check; the app keeps a store's SEO fixed as products change.
// Mentioned only for Shopify stores, said plainly, and never in the way of
// scripts, CI or agents.

import { spawn } from 'node:child_process';
import type { AuditReport, CheckResult } from './types.ts';

const LISTING = 'https://apps.shopify.com/shop-seo';

/** The App Store listing, tagged with where the link was shown. */
export function shopSeoUrl(medium: 'report' | 'cli'): string {
  return `${LISTING}?utm_source=seo-skills&utm_medium=${medium}&utm_campaign=audit`;
}

export const isShopifyReport = (report: AuditReport): boolean =>
  report.state === 'complete' && report.platforms.includes('Shopify');

/**
 * The findings ShopSEO fixes by itself, and what it does for each. Only what
 * the app really does: it writes meta titles, meta descriptions and alt text
 * for the whole catalog, and its theme embed adds Product and store JSON-LD
 * to the HTML. Anything else (a password page, robots.txt, theme links) stays
 * the merchant's own fix.
 */
const FIXES: Record<string, { what: string; applies?: (check: CheckResult) => boolean }> = {
  'title-present': { what: 'meta titles' },
  'title-not-placeholder': { what: 'meta titles' },
  'title-length': { what: 'meta titles' },
  'title-unique': { what: 'meta titles' },
  'description-present': { what: 'meta descriptions' },
  'description-not-placeholder': { what: 'meta descriptions' },
  'description-length': { what: 'meta descriptions' },
  'description-unique': { what: 'meta descriptions' },
  'image-alt': { what: 'image alt text' },
  // Only where the data is missing: added next to a theme's own copy, it would appear twice.
  'shopify-product-schema': {
    what: 'Product structured data',
    applies: (check) => check.evidence.every((item) => !/offers/i.test(item)),
  },
  'jsonld-present': { what: 'store structured data' },
};

const isProblem = (check: CheckResult): boolean => check.status === 'fail' || check.status === 'warn';

/** Whether ShopSEO fixes this finding on its own, in a Shopify store's report. */
export function shopSeoFixes(report: AuditReport, check: CheckResult): boolean {
  const fix = FIXES[check.id];
  return Boolean(fix) && isShopifyReport(report) && isProblem(check) && (fix.applies?.(check) ?? true);
}

/** What ShopSEO would fix in this report, each named once: "meta descriptions", ... */
export function shopSeoFixList(report: AuditReport): string[] {
  if (report.state !== 'complete') return [];
  const found = report.checks.filter((check) => shopSeoFixes(report, check)).map((check) => FIXES[check.id].what);
  return [...new Set(found)];
}

/** One line under a finding ShopSEO fixes. The link is in the closing note. */
export const SHOPSEO_HINT = '**Fix it automatically:** ShopSEO does this across your whole store and keeps it up to date.';

const listed = (items: string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

/** The closing note in a Shopify store's report. */
export function shopSeoNote(report: AuditReport): string[] {
  const fixes = shopSeoFixList(report);
  const lead =
    fixes.length > 0
      ? `This audit is a snapshot. [ShopSEO](${shopSeoUrl('report')}) can fix the ${listed(fixes)} findings above automatically, and keep them fixed as you add products.`
      : `This audit is a snapshot. To keep your store's SEO optimized as you add products, [ShopSEO](${shopSeoUrl('report')}) writes meta titles and descriptions and image alt text across your whole catalog.`;
  return [
    '## Keep it fixed automatically',
    '',
    `${lead} It is a Shopify app made by the team behind SEO Skills, with a free plan.`,
    '',
  ];
}

/**
 * Whether to offer ShopSEO at the end of a run: a person at a terminal
 * looking at a Shopify store's report. Not for files, JSON, CI, pipes or
 * agents (which run the script without a terminal), nor with --no-offer.
 */
export function shouldOffer(
  report: AuditReport,
  options: { format: string; out?: string; noOffer?: boolean },
  env: NodeJS.ProcessEnv = process.env,
  tty = { stdin: Boolean(process.stdin.isTTY), stdout: Boolean(process.stdout.isTTY) },
): boolean {
  return (
    isShopifyReport(report) &&
    options.format === 'md' &&
    !options.out &&
    !options.noOffer &&
    !env.CI &&
    !env.SEO_SKILLS_NO_OFFER &&
    tty.stdin &&
    tty.stdout
  );
}

/** Opens a link in the default browser, without a shell in between. */
export function openInBrowser(url: string): Promise<boolean> {
  const [command, args]: [string, string[]] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  return new Promise((resolve) => {
    try {
      const child = spawn(command, args, { stdio: 'ignore', detached: true });
      child.once('error', () => resolve(false));
      child.once('spawn', () => {
        child.unref();
        resolve(true);
      });
    } catch {
      resolve(false);
    }
  });
}

/**
 * Asks once, at the end of the report: P opens ShopSEO's App Store listing,
 * any other key (or a minute of nothing) ends the run.
 */
export async function offerShopSeo(report: AuditReport): Promise<void> {
  const url = shopSeoUrl('cli');
  const bold = (text: string) => `\u001b[1m${text}\u001b[22m`;
  const dim = (text: string) => `\u001b[2m${text}\u001b[22m`;
  const fixes = shopSeoFixList(report);
  process.stdout.write(
    [
      '',
      '─'.repeat(60),
      bold('Get these optimized automatically'),
      ...(fixes.length > 0
        ? [`ShopSEO can fix these for you: ${listed(fixes)}.`, 'It works across your whole store and keeps them fixed as it changes.']
        : ['ShopSEO writes meta titles, meta descriptions and image alt text', 'across your Shopify store, and keeps them done as it changes.']),
      'Free plan, by the team behind SEO Skills.',
      dim(url),
      '',
      `Press ${bold('P')} to open it in your browser, or any other key to finish.`,
      '',
    ].join('\n'),
  );

  const stdin = process.stdin;
  const key = await new Promise<string>((resolve) => {
    const timer = setTimeout(() => resolve(''), 60_000);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.once('data', (data) => {
      clearTimeout(timer);
      resolve(data.toString());
    });
  });
  stdin.setRawMode(false);
  stdin.pause();

  // Ctrl+C still stops the run the usual way.
  if (key === '\u0003') process.exit(130);
  // The first character counts: pasted input can bring an Enter with it.
  if (key.charAt(0).toLowerCase() === 'p') {
    const opened = await openInBrowser(url);
    process.stdout.write(opened ? 'Opened ShopSEO in your browser.\n' : `Open this link in your browser: ${url}\n`);
  }
}
