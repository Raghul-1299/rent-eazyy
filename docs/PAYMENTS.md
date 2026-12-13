# V9 payment testing

## Three different environments
- **Mock:** Rent Edunga acts as a pretend provider; select success, failure or cancellation. No actual payment instrument or account required.
- **Razorpay Test:** real Razorpay API and checkout with simulated money. Requires your own dashboard Test key ID and secret. Test credentials for cards/UPI are documented by Razorpay, not the same thing as API keys.
- **Live:** real funds. V9 intentionally refuses live keys. Before allowing live money, implement webhooks with raw-body signature verification and reconciliation, durable database, idempotent refund/cancellation, reservation expiry, duplicate attempt management, recurring billing mandates, monitoring, data protection, merchant activation, and production QA.

## Mock test example
Voltas 1 ton, 12-month base plan ₹999/month, quantity 1. Deposit ₹999, first charge ₹1,998. Place order on PIN 600001 and fictional address. In checkout select method Test UPI and Mock result failure: no order. Repeat with cancel: no order. Repeat with success: payment attempt gets server-issued TESTPAY reference and one linked order; stock decreases by one. View Admin → Payments. No money moves. Failure and cancellation are recorded. Replaying the same success attempt returns the same order; a new checkout attempt is a new purchase.

## Actual sandbox (optional)
1. Sign up/sign in: https://dashboard.razorpay.com/ . Switch to Test Mode.
2. Generate test API keys using the dashboard (Account & Settings / API Keys, wording may vary). Keep the key secret private. Configure automatic capture in the test dashboard if needed.
3. Stop the V9 server. In the project root create `.env` by copying `.env.example`. Set PAYMENT_PROVIDER=razorpay, RAZORPAY_KEY_ID to your rzp_test_... value, RAZORPAY_KEY_SECRET to your own secret. Keep PORT=3009. Do not send these secrets to chat or commit them.
4. Run `npm.cmd run preview:offline`. Verify checkout shows Razorpay Test only. The npm scripts load `.env` automatically. Existing PowerShell environment variables can override .env, so clear stale variables if needed.
5. Choose an item and rental plan and use fictional delivery details. The actual Razorpay checkout should open. Choose a supported method and use official test data (not real payment details). Test UPI success@razorpay / failure@razorpay if offered; otherwise use official test card/bank simulation from the docs below.
6. Confirm payment is captured in the Test dashboard; app should show a linked confirmed rental and `pay_...` reference. Try failure or dismiss separately: no confirmation. Pending gateway attempts may remain Pending until manually reconciled. If you see a captured test payment without an order, do not blindly retry: inspect Admin → Payments and dashboard. V9 has no automatic webhook recovery or refunds.
7. Return to PAYMENT_PROVIDER=mock to demo without a provider account. Restart server.

## Reference docs
- https://razorpay.com/docs/payments/dashboard/test-live-modes/
- https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/
- https://razorpay.com/docs/payments/payments/test-card-details/

Actual gateway browser checkout and sandbox network integration have not been executed by the author. The gateway adapter test uses a local stub only. V9 rejects missing/invalid test keys on startup rather than silently switching payment modes.
