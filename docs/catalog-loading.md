# Catalog first-load recovery

The public catalog previously used Axios's shared 30-second timeout and immediately showed an error on the first failed GET. Clicking **Retry catalog** started a new request, which often succeeded after the backend had started.

On 29 November 2026, the connected Render service confirmed `plan: free`. [Render documents](https://render.com/docs/free#spinning-down-on-idle) that idle free services sleep and can take about a minute to start again. That exceeds the former frontend timeout and is consistent with the reported first-load failure. The warm production catalog returned all 34 records in about 2.5 seconds during the baseline browser check. Render log retrieval was unavailable, so a specific historical failed request was not identified in runtime logs.

`frontend/src/services/catalogRequest.ts` provides opt-in recovery for public catalog reads:

- A 45-second timeout per GET, up to three total attempts, with one- and two-second delays between attempts.
- Retry network failures, timeouts, HTTP 408/502/503/504 and an HTML host-startup response.
- Show a longer-loading message after eight seconds and announce automatic retry progress.
- Cancel requests and backoff timers on navigation or search changes, preventing obsolete results from updating the page.
- Keep the final error and manual retry available after a persistent outage.
- Do not replay authentication, account saves, publishing, discovery or other mutations. Validation/permission failures are not retried.

Both `/schemes` and `/certificates` use this recovery for their live lists. Direct catalog detail links use it as well. No database migration or new environment variable is required. This handles startup delays; it does not remove Render's free-service idle policy.

The reported `runtime.lastError` asynchronous-message-channel warning concerns [Chrome extension messaging](https://developer.chrome.com/docs/extensions/develop/concepts/messaging). JANASEVA's catalog does not use that API. The live browser check without user extensions produced no page error. If the warning persists independently of catalog loading, compare an Incognito window with extensions disabled to identify its source.

## Verification

Install both existing application dependency sets and build the backend before running the browser tests, since they reuse its Playwright installation and browser settings:

```powershell
npm --prefix backend ci
npm --prefix frontend ci
npm --prefix backend run build
npm --prefix frontend run build
npm --prefix frontend run test:catalog-loading
```

The browser tests exercise the production frontend build with intercepted API responses; no fixture is written to the production database. Nine scenarios passed: first 503 recovery, network recovery, HTML startup response, bounded outage/manual retry, non-retryable validation error, search cancellation, direct detail recovery, certificate list recovery and a real 31-second first response. Node reports ten passing tests including the parent test. The frontend production build and TypeScript check passed.
