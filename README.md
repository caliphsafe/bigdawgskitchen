# Big Dawgs Kitchen | GitHub + Google Apps Script

## What is included

A GitHub/Vercel-ready website with a Google Apps Script backend. The same source can also be deployed directly on Apps Script. Google Sheets stores orders. No external database, AI-generated photographs, or third-party email relay is required.

**No unpaid slot holds.** An unpaid order is only a payment intent. Capacity is always 30 minus the number of plates whose payments are verified and confirmed. Pending orders never reserve capacity. Verification is serialized with a script lock; the application cannot confirm a 31st plate. Cash App is an external payment service, so it cannot atomically reserve a slot when someone pays. When more payments arrive than the remaining capacity, the unmatched/over-capacity payments are flagged for manual review and refund in Cash App. The website does not move money or issue refunds.

Prices are per plate: $18 pickup in Fall River, MA; $20 delivery in Fall River or New Bedford, MA. The full pickup address is required when publishing and is only revealed on a paid, confirmed, private order page and its confirmation email. Actual delivery addresses and contact information are stored in the private spreadsheet.

## One-time installation

1. Sign into **bigdawkskitchen@gmail.com** at https://script.google.com. The setup deliberately rejects any other account.
2. Create a standalone Apps Script project named **Big Dawgs Kitchen**.
3. Replace the default contents of the editor's `Code.gs` with everything in this package's `Code.gs`.
4. Click **+ > HTML**, name it **Index** (the editor adds .html), and replace its contents with the entire `Index.html`. Save the project.
5. Choose `setup_` from the function selector and run it. If the editor does not list private functions, temporarily add `function initializeKitchen() { setup_(); }`, run that helper once, then remove the helper before deployment. Authorize access to Sheets, Drive, Gmail, Mail and script triggers when Google prompts. This creates the private **Big Dawgs Kitchen Orders** spreadsheet and installs a one-minute receipt-checking trigger. The script reads receipt notices and sends confirmation emails, but does not modify or forward your Gmail messages.
6. Open the execution log. Copy the generated 64-character chef access code into a password manager; never give it to customers. Copy the spreadsheet URL. If the access code is lost, run `resetAdminKey_` privately from the editor (same temporary wrapper approach if necessary), which invalidates the old code. Do not publish either wrapper.
7. From **Project Settings**, set time zone to **America/New_York** (also set in the supplied optional manifest).
8. Click **Deploy > New deployment > Web app**. Description: Big Dawgs Kitchen v1.0. **Execute as: Me (the kitchen account)**. **Who has access: Anyone**. Never share the private spreadsheet, script properties, or access code publicly. Google may require additional authorization. Copy the resulting deployed **/exec** URL, not the test /dev URL. Use the /exec URL as the customer website; append `?admin=1` for chef sign-in.
9. In the chef dashboard, create a weekly menu. Set a 5, 6 or 7 day preorder window; a fulfillment date and time; main dish; main side; two or more second sides; default drinks Water, Coke and Sprite; and the real Fall River pickup address. The optional photo upload is for authentic photos of the actual plate. Publishing creates a new order-sheet tab and a week-specific share link.

Do not publish the sample preview order or address. The actual deployment starts with no active menu.

## Choose a memorable chef password

The default 64-character access code remains valid until you set a new password. Use four or more unrelated, randomly chosen words (16–128 characters; case sensitive; no leading/trailing spaces). Do not reuse a password or use the business name, public details, or an obvious phrase.

1. In the kitchen account's Apps Script editor, update `Code.gs` to the current repository version (and `Index.html` for the login wording). Save.
2. In **Project Settings > Script properties**, add `NEW_CHEF_PASSWORD` with your chosen password as its value. Save. This is temporary; do not change `BRIDGE_SECRET` or manually edit `ADMIN_HASH`.
3. At the very bottom of `Code.gs`, outside all functions, add `function changeChefPassword() { setAdminPassword_(); }`. Save. Select `changeChefPassword` in the editor and click Run. The helper stores a salted hash, deletes the temporary plaintext property, and invalidates the old code. The password is not printed in the log.
4. Remove the entire temporary `changeChefPassword` wrapper, leaving the private `setAdminPassword_` function in the source. Save. If there is already a deployment, choose **Deploy > Manage deployments > Edit > New version > Deploy**. The `/exec` URL and Vercel bridge secret remain unchanged. If not yet deployed, continue the initial deployment steps.
5. Sign into `/admin` with the new password. If you lose it, repeat these steps with a new password. Do not share the project or publish the temporary wrapper. If the helper fails, remove or correct the temporary property before leaving the editor.

## Connect the GitHub website to Google Apps Script

This is optional if using the Google-hosted website. For the GitHub/Vercel website:

1. Import [caliphsafe/bigdawgskitchen](https://github.com/caliphsafe/bigdawgskitchen) into Vercel as a new project. Use the root directory and the default settings in `vercel.json`. No external package or database installation is needed. The build uses `npm run build`.
2. Generate a **64-character hexadecimal** random secret on your own computer (for example, `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Keep it private. This is a separate key from the chef access code.
3. In Google Apps Script > Project Settings > Script properties > Add script property, set the property name to `BRIDGE_SECRET` and its value to the generated secret. Save.
4. In Vercel > project > Settings > Environment Variables, add:
   - `BDK_APPS_SCRIPT_URL`: the full Google web app deployment URL ending in `/exec`.
   - `BDK_BRIDGE_SECRET`: the exact same secret you saved in Apps Script.
   Set both for Production (and Preview only if you intend previews to use your real order data). Never commit them to GitHub or make them public.
5. Redeploy the Vercel project. Customer page is `/`, chef dashboard is `/admin` or `/?admin=1`.
6. Verify the public page shows the published real menu and the chef login loads. The private status link uses the browser URL fragment on the Vercel site so the order key is not sent in the HTTP page URL.
7. For a later Apps Script source change, save the new code in Google and go to Deploy > Manage deployments > Edit > New version > Deploy. The existing /exec URL remains stable under the same deployment.

**Important:** the public GitHub repository contains source only. Until both server environment variables are configured, the website refuses all ordering operations. It does not accept dummy orders or simulate payments.

## Cash App matching (CutFlow-inspired)

The app uses the exact same high-level sequence as CutFlow: create an order reference, send the exact amount to the Cash App recipient with the reference in the note, verify the received payment email, and update the customer's live confirmation page.

1. Verify that **$thecomedian420** is the intended recipient and that it can accept business payments. The chef must review applicable Cash App Business terms and fees.
2. Configure Cash App to deliver authentic incoming payment-received email notices directly to **bigdawkskitchen@gmail.com**. If the Cash App account uses a different email, adjust the notification address through Cash App's authorized settings if supported; otherwise use the manual confirmation fallback. Forwarded or unauthenticated emails do not auto-confirm.
3. In the chef dashboard > Cash App settings, inspect a genuine payment-received email in Gmail. Enter its **exact sender address** and **exact subject template**. Replace the changing payment amount with `{amount}`; replace the changing payer name with `{payer}` when appropriate. The example placeholder is not a claim about the actual Cash App receipt format. The subject template requires a clear incoming-payment indication such as “sent you” or “payment received.” The verified receipt body must include the exact BDK note. Confirm the genuine format before enabling the checker.
4. With the chef's permission, do an end-to-end real purchase test before inviting clients to order. Ensure Cash App actually includes the payment note in the received notice; check Gmail's original message authentication, amount, note, and receiver. The app requires the first Google authentication result to show DMARC/DKIM pass, exact configured provider sender and delivery to the kitchen inbox, an exact subject amount, a unique BDK code, eligible order, correct timing, and available paid capacity. If the real format is unsupported, leave automatic matching disabled and use the verified manual confirmation button until the parser is adapted.
5. The one-minute trigger polls recent direct receipts. The customer page checks order status every six seconds and on return from Cash App. The exact same page becomes confirmed, and the kitchen account sends a confirmation email. Gmail or Apps Script quotas and trigger delays can affect timing.
6. On the chef dashboard, open the order, independently verify the exact amount and note in Cash App's activity feed, then enter the transaction reference and amount and choose **Confirm payment and order**. This is the fallback when email matching is unavailable or ambiguous. If payment is received after sellout, review it in Cash App and refund manually; record the refund in the dashboard only after completion. A review order that never received a confirmed slot is unpaid in the capacity calculation and can be cancelled with a note after refund.

## Optional separate Cash App receipt inbox

Use this if the Cash App payment-received messages arrive directly in a different Gmail account. Keep the kitchen project, spreadsheet, password, Vercel URL and existing `BRIDGE_SECRET` unchanged. The private inbox address and separate relay key must never be committed to GitHub or entered in the public website. Only the inbox owner should authorize the watcher.

1. In the existing **kitchen account** Apps Script project, update `Code.gs` and `Index.html` to the latest source. Ensure the manifest still uses V8. Add `RECEIPT_RELAY_INBOX` in Script Properties, with the actual separate Gmail recipient address. This disables scanning the kitchen inbox for payment notices, but its existing trigger still sends pending confirmation emails.
2. Temporarily append `function initializeReceiptRelay() { prepareReceiptRelay_(); }` at the bottom of kitchen `Code.gs` (outside all functions). Save, run it from the editor, and copy the generated 64-character relay key from the execution log. It automatically saves `RECEIPT_RELAY_SECRET` in the kitchen project. Keep this separate from the website bridge key and chef password. Remove the temporary wrapper, save, and update the existing deployment using **Deploy > Manage deployments > Edit > New version > Deploy**. Keep the same `/exec` URL.
3. Sign in to the **separate receipt Gmail** account at script.google.com and create a new standalone project called `Big Dawgs Kitchen Receipt Watcher`. Replace its `Code.gs` with `receipt-watcher/Code.gs`. Ensure the V8 runtime is enabled. No HTML file, Google Sheet, web app deployment, or Vercel connection is required for the watcher.
4. In that project's Script Properties add `KITCHEN_WEB_APP_URL` (the existing kitchen `/exec` URL, not the Vercel URL) and `RECEIPT_RELAY_SECRET` (the generated relay key). Save. Select `initializeReceiptWatcher`, click Run, and authorize the requested Gmail, external requests and trigger permissions under the separate account. It verifies the signed connection and installs one minute-based `scanReceiptInbox` trigger. A message that matching is disabled is normal before the genuine receipt format is configured. The watcher uses GmailApp with Gmail authorization; it only searches for the verified sender and processes messages matching the template and BDK reference. It sends no full email bodies, attachments, unrelated emails or mailbox credentials to the kitchen, only matched receipt metadata.
5. In the kitchen admin > Cash App settings, verify the actual direct payment-received email source and subject using the separate inbox. Configure the exact sender and subject template, and enable matching only after confirming that the actual receipt contains the BDK note and genuine payment details. The watcher reads these settings from the kitchen on each scan. The dashboard shows the configured receipt inbox and latest watcher connection. Run `scanReceiptInbox` from the separate Apps Script editor to test immediately. The kitchen's existing trigger sends any outstanding confirmation emails.
6. Arrange an approved real end-to-end purchase and verify the receipt log, order status, confirmation email and capacity before accepting customer orders. The watcher authenticates Gmail's original recipient and provider DMARC/DKIM results and sends a short-lived HMAC-signed event. The kitchen validates the signed event, configured sender, amount and code and uses its existing locked, deduplicated confirmation logic. If a genuine receipt does not have the required format or appears forwarded, use verified manual confirmation instead. To stop the watcher, disable automatic matching in the dashboard and/or delete its trigger. To switch back to direct kitchen receipts, remove both relay properties from the kitchen project, then review its sender/template settings.

## Weekly order workbook

- **Weeks**: published dates, deadlines, menu details, photos, private pickup address, state and tab names.
- **Receipts**: authenticated matched payment message IDs, received dates, amounts, result and subject. No receipt body is stored.
- **Orders YYYY-MM-DD**: one new sheet for each week. Order code, name, email, phone, delivery address/city/state/ZIP, fulfillment, quantity, per-plate options, total, payment status, payment confirmation, payment reference, source, and notification state. The status key hash is hidden.

Do not manually edit status, payment confirmation, order quantity or identifiers in the spreadsheet; the application uses a script lock to enforce capacity. Make those changes through the chef dashboard, and keep spreadsheet sharing restricted.

## Local validation and limitations

- Server unit/integration tests in `tests/server.test.cjs` run with mocked Apps Script services: `npm test`. They verify exact $18/$20 calculations, multiple plates, city limits, no unpaid holds, idempotent submission, private pickup address, admin access, exact-payment matching, authenticated receipt matching, rejection of spoofed / wrong-amount receipts, deduplication, over-capacity review, refund release and order-window closure.
- The separate HTML preview is a demonstration with simulated orders/payment, never a live payment page. Its chef login is `demo`. The production file is `Index.html`. The preview can be opened in a modern browser and does not send money.
- The UI smoke test is provided in `tests/ui.test.cjs`; it requires Playwright and an installed Chromium browser. The local executor lacked Chromium's actual browser binary, so this browser test could not run here. JS syntax checks pass. Live Google Apps Script deployment, actual Sheet creation and real Cash App receipt confirmation require the chef account and a real receipt.
- Apps Script and Gmail services are subject to quotas. Public checkout can only be a low-volume solution, which fits a weekly limit of 30 paid plates. Exact delivery-area eligibility uses the two allowed cities and a five-digit ZIP; it does not verify street-level city boundaries or deliverability. Do not claim an automatically calculated route or mileage.
