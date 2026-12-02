// ShopSEO: the Shopify app made by the same team as SEO Skills. The audit is
// a one-off check; the app keeps a store's SEO fixed as products change.
// Mentioned only for Shopify stores, said plainly, and never in the way of
// scripts, CI or agents.

import { spawn } from 'node:child_process';
import type { AuditReport } from './types.ts';

const LISTING = 'https://apps.shopify.com/shop-seo';

/** The App Store listing, tagged with where the link was shown. */
export function shopSeoUrl(medium: 'report' | 'cli'): string {
  return `${LISTING}?utm_source=seo-skills&utm_medium=${medium}&utm_campaign=audit`;
}

export const isShopifyReport = (report: AuditReport): boolean =>
  report.state === 'complete' && report.platforms.includes('Shopify');

/** The closing note in a Shopify store's report. */
export function shopSeoNote(): string[] {
  return [
    '## Keep it fixed automatically',
    '',
    `This audit is a snapshot. To keep your store's SEO optimized as you add products, [ShopSEO](${shopSeoUrl('report')}) fixes meta titles and descriptions, image alt text and broken links across your whole catalog. It is a Shopify app made by the team behind SEO Skills, with a free plan.`,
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
export async function offerShopSeo(): Promise<void> {
  const url = shopSeoUrl('cli');
  const bold = (text: string) => `\u001b[1m${text}\u001b[22m`;
  const dim = (text: string) => `\u001b[2m${text}\u001b[22m`;
  process.stdout.write(
    [
      '',
      '─'.repeat(60),
      bold('Keep your SEO optimized automatically'),
      'ShopSEO fixes meta tags, image alt text and broken links across your',
      'Shopify store as it changes. Free plan, by the team behind SEO Skills.',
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
