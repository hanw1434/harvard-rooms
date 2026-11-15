import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { githubAlerter } from "./alerts";
import { siteConfig } from "./site-config";

const TOKEN = "github_pat_11FAKE0TOKEN0FOR0TESTS";
const ALERT = {
  title: "Alert: LibCal main site unreachable",
  body: "LibCal's main site (https://libcal.library.harvard.edu) failed 3 refreshes in a row.",
};
const ISSUES = `https://api.github.com/repos/${siteConfig.alerts.repo}/issues`;

/** A request as GitHub would see it. */
type Request = { method: string; url: string; headers: Headers; body?: string };

/**
 * A fake GitHub: `openIssues` are the repo's open issues (and pull requests), `answer` can give another response to a
 * request. It records every request, and opens nothing for real.
 */
function fakeGitHub(
  openIssues: { title: string; pull_request?: object }[] = [],
  answer: (request: Request) => Response | Error | undefined = () => undefined,
) {
  const requests: Request[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const request = {
      method: init?.method ?? "GET",
      url: String(input),
      headers: new Headers(init?.headers),
      body: init?.body ? String(init.body) : undefined,
    };
    requests.push(request);
    const answered = answer(request);
    if (answered instanceof Error) throw answered;
    if (answered) return answered;
    if (request.method === "GET") return Response.json(openIssues);
    return Response.json({ number: 99, html_url: "https://github.com/hanw1434/harvard-rooms/issues/99" }, { status: 201 });
  };
  return { requests, fetchFn };
}

/** Everything written to the console, as one string. */
const consoleOutput = () =>
  [console.error, console.warn, console.log, console.info]
    .flatMap((method) => vi.mocked(method).mock.calls)
    .map((args) => args.map((arg) => (arg instanceof Error ? `${arg.message} ${arg.stack}` : String(arg))).join(" "))
    .join("\n");

beforeEach(() => {
  for (const method of ["error", "warn", "log", "info"] as const) vi.spyOn(console, method).mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("GitHub alerts", () => {
  it("opens an issue labelled needs-triage with the alert's title and body, with the token from the environment", async () => {
    const github = fakeGitHub([{ title: "Some other issue" }]);

    await githubAlerter({ token: TOKEN, fetchFn: github.fetchFn })(ALERT);

    const [check, open] = github.requests;
    expect(check).toMatchObject({ method: "GET", url: `${ISSUES}?state=open&per_page=100` });
    expect(open).toMatchObject({ method: "POST", url: ISSUES });
    expect(JSON.parse(open.body!)).toEqual({ ...ALERT, labels: ["needs-triage"] });
    for (const request of [check, open]) {
      expect(request.headers.get("Authorization")).toBe(`Bearer ${TOKEN}`);
      expect(request.headers.get("Accept")).toBe("application/vnd.github+json");
      expect(request.headers.get("User-Agent")).toBeTruthy(); // GitHub requires one
    }
    expect(github.requests).toHaveLength(2);
  });

  it("does nothing when an open issue has the same title", async () => {
    const github = fakeGitHub([{ title: "Some other issue" }, { title: ALERT.title }]);

    await githubAlerter({ token: TOKEN, fetchFn: github.fetchFn })(ALERT);

    expect(github.requests.map((request) => request.method)).toEqual(["GET"]);
  });

  it("isn't put off by a pull request with the same title", async () => {
    const github = fakeGitHub([{ title: ALERT.title, pull_request: {} }]);

    await githubAlerter({ token: TOKEN, fetchFn: github.fetchFn })(ALERT);

    expect(github.requests.map((request) => request.method)).toEqual(["GET", "POST"]);
  });

  it("handles an alert of one kind once per siteConfig.alerts.repeatAfter, however many arrive together", async () => {
    const github = fakeGitHub();
    let now = 0;
    const alert = githubAlerter({ token: TOKEN, fetchFn: github.fetchFn, now: () => now });

    await Promise.all(Array.from({ length: 5 }, () => alert(ALERT)));
    expect(github.requests.map((request) => request.method)).toEqual(["GET", "POST"]);

    now += siteConfig.alerts.repeatAfter * 1000 - 1;
    await alert(ALERT);
    expect(github.requests).toHaveLength(2);

    // Another kind isn't held back.
    await alert({ ...ALERT, title: "Alert: LibCal main site refusing requests" });
    expect(github.requests).toHaveLength(4);

    now += 1;
    await alert(ALERT);
    expect(github.requests).toHaveLength(6);
  });

  it("tries again on the next alert when GitHub failed", async () => {
    let down = true;
    const github = fakeGitHub([], () => (down ? new Response("Unavailable", { status: 503 }) : undefined));
    const alert = githubAlerter({ token: TOKEN, fetchFn: github.fetchFn, now: () => 0 });

    await alert(ALERT);
    down = false;
    await alert(ALERT);

    expect(github.requests.map((request) => request.method)).toEqual(["GET", "GET", "POST"]);
  });

  it("only logs the alert when there's no token", async () => {
    const github = fakeGitHub();

    await githubAlerter({ token: undefined, fetchFn: github.fetchFn })(ALERT);
    await githubAlerter({ token: "", fetchFn: github.fetchFn })(ALERT);

    expect(github.requests).toEqual([]);
    expect(consoleOutput()).toContain(ALERT.title);
    expect(consoleOutput()).toContain(ALERT.body);
    expect(consoleOutput()).toContain("ALERT_GITHUB_TOKEN");
  });

  it.each([
    ["GitHub refuses the token", () => new Response(`Bad credentials for ${TOKEN}`, { status: 401 })],
    ["GitHub can't be reached", () => new TypeError(`fetch failed (Authorization: Bearer ${TOKEN})`)],
    ["GitHub fails to open the issue", (request: Request) =>
      request.method === "POST" ? new Response("Server error", { status: 500 }) : undefined],
  ])("logs, without throwing, when %s", async (_, answer) => {
    const github = fakeGitHub([], answer);

    await expect(githubAlerter({ token: TOKEN, fetchFn: github.fetchFn })(ALERT)).resolves.toBeUndefined();

    expect(consoleOutput()).toContain(ALERT.title);
  });

  it("never puts the token in a log or an issue", async () => {
    const leaky = { ...ALERT, body: `${ALERT.body}\nError: ${TOKEN} rejected` }; // as if an error carried it
    const failures = [
      () => new Response(`Bad credentials for ${TOKEN}`, { status: 401 }),
      () => new TypeError(`fetch failed (Authorization: Bearer ${TOKEN})`),
      () => undefined,
    ];
    const posted: string[] = [];
    for (const failure of failures) {
      const github = fakeGitHub([], failure);
      await githubAlerter({ token: TOKEN, fetchFn: github.fetchFn })(leaky);
      posted.push(...github.requests.flatMap((request) => request.body ?? []));
    }

    expect(posted).toHaveLength(1);
    expect(posted[0]).toContain("[redacted] rejected");
    expect(consoleOutput()).not.toContain(TOKEN);
    expect(posted.join("\n")).not.toContain(TOKEN);
  });
});
