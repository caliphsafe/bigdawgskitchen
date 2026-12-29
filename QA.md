# QA
- [x] Source JS syntax checked.
- [x] Server logic exercised with mocked Apps Script services: unpaid intents do not reduce capacity; paid cap 30; authentic exact receipt check; spoof/wrong amount rejected; duplicate handling; customer status private; pickup address only after verified payment; delivery city restriction; manual confirmation; refund/close.
- [ ] Browser smoke test (requires working Chromium installation).
- [ ] Run setup in actual kitchen Google account, inspect created workbook and deployed customer/admin endpoints.
- [ ] Verify actual notification format from genuine Cash App receipt and a real approved payment.
- [ ] Confirm live payment status, customer confirmation email, pickup-address privacy, no access to private Google Sheet from anonymous account, and payment concurrency.

- [x] Vercel build and bridge tests: production template rendering, method allowlist, same-origin JSON requests, missing configuration fail-closed, server-only secret.
- [ ] Import GitHub repo into Vercel, set private bridge environment variables, and verify live Google integration.

- [x] Separate receipt inbox integration: simulated signed relay, wrong key/inbox/tampering rejection, authenticated messages only, correct amount, duplicate handling, disabled matching, confirmation-email retry.
- [ ] Authorize and test the standalone watcher using the actual receipt inbox and a genuine Cash App received-payment notification.
