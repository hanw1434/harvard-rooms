// Alerts for the owner, opened as GitHub issues through GitHub's REST API.

import { siteConfig } from "./site-config";

/** An alert, opened as a GitHub issue with this title and body (Markdown). */
export type Alert = { title: string; body: string };

/** Open issues as GitHub lists them; pull requests are listed too. */
type Issue = { title: string; pull_request?: object };

/**
 * Opens an alert as an issue in siteConfig.alerts.repo, labelled siteConfig.alerts.label, unless an open issue has
 * its title. Without a token it only logs the alert. An alert of one kind (title) is handled at most once per
 * siteConfig.alerts.repeatAfter, so a burst opens one issue. It never throws, and the token never reaches a log or an
 * issue.
 * shortcut: the once-per-kind limit is per server instance; two instances alerting at the same moment could each open
 * an issue. Keep the limit in a shared store (e.g. a KV store) if duplicates turn up.
 */
export function githubAlerter({
  token,
  fetchFn = fetch,
  now = Date.now,
}: {
  token: string | undefined;
  fetchFn?: typeof fetch;
  now?: () => number;
}) {
  const handledAt = new Map<string, number>();
  const redact = (text: string) => (token ? text.replaceAll(token, "[redacted]") : text);

  async function github(path: string, init: RequestInit = {}) {
    const response = await fetchFn(`https://api.github.com/repos/${siteConfig.alerts.repo}${path}`, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": `${siteConfig.name.replace(/\s/g, "")}-alerts`,
      },
      signal: AbortSignal.timeout(siteConfig.requestTimeout * 1000),
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${init.method ?? "GET"} ${path}`);
    return response.json();
  }

  return async function alert({ title, body }: Alert): Promise<void> {
    const last = handledAt.get(title);
    if (last !== undefined && now() - last < siteConfig.alerts.repeatAfter * 1000) return;
    handledAt.set(title, now());
    if (!token) {
      console.error(`${title} (set ALERT_GITHUB_TOKEN to open alerts as GitHub issues)\n${body}`);
      return;
    }
    try {
      // shortcut: only the 100 newest open issues are looked at; page through them if the repo ever has more open.
      const open: Issue[] = await github("/issues?state=open&per_page=100");
      if (open.some((issue) => issue.title === title && !issue.pull_request)) return;
      const issue = await github("/issues", {
        method: "POST",
        body: JSON.stringify({ title, body: redact(body), labels: [siteConfig.alerts.label] }),
      });
      console.log(`${title}: opened ${issue.html_url}`);
    } catch (error) {
      handledAt.delete(title); // so the next alert of this kind tries again
      // Only the message, redacted: an error object could carry more.
      const reason = error instanceof Error ? error.message : String(error);
      console.error(redact(`${title}: couldn't open it as a GitHub issue (${reason})\n${body}`));
    }
  };
}
