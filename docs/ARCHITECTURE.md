# V9 architecture

```mermaid
flowchart TD
 A[React customer and admin interfaces] --> B[Node REST API]
 B --> C[SQLite catalogue, PINs, users, orders and payment attempts]
 B --> D[Mock provider]
 B --> E[Razorpay Test API only]
 A --> F[Optional OpenStreetMap iframe]
 D --> B
 E --> B
```

Payment: customer submits cart and address → server validates PIN, stock and price → records payment attempt and quote → mock outcome or test gateway checkout → server validates ownership, signature (gateway), amount and capture → transactional order creation and stock decrement. Failure/cancel do not create order. Replayed attempt returns same order. Admin sees ledger. Production recovery, refunds and actual monthly collection are not implemented.

V9: private service allowlist, local-only OTP challenges and optional demo mobile, manually assigned rental location columns on orders, and comparison tray. Original concept WebP assets are served from public/images.
