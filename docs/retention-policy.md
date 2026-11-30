# Data retention policy (draft for legal review) — 30 Nov 2026

| Data | Kept for | Then | Legal basis |
|---|---|---|---|
| Client coaching data (intake, measurements, targets, plans, logs, reviews) | While enrolled, plus 12 months after the last activity of an ended programme | Erasure request opens automatically; client gets 48-hour notice; admin erases | DPDP Act 2023 s.8(7)–(8): erase when the purpose is no longer served; Rule 8(2) notice |
| Health disclosures (cycle, conditions, medicines, allergies) | While health-disclosure consent is active | Removed from the app immediately on withdrawal | DPDP Act s.6(4)–(6): withdrawal stops processing |
| Sealed copy of erased or withdrawn data | 366 days from erasure, unreadable through the app | Destroyed automatically | DPDP Rules 2025, Rule 8(3): personal data, traffic data and processing logs kept at least one year |
| Audit log | 400 days | Pruned automatically | Rule 6 (logs ≥ 1 year); CERT-In Directions, 28 Apr 2022 (ICT logs ≥ 180 days, in India) |
| Invoices and payment records (future) | 72 months from the annual-return due date, if GST-registered | Erased | CGST Act 2017, s.36 |

Notes
- The three-year inactivity rule in the Third Schedule of the DPDP Rules applies only to large e-commerce, online-gaming and social-media platforms; it does not apply here. The 12-month period is a business choice and must appear in the notice.
- All data is stored in India (Supabase ap-south-1, Mumbai).
- The daily retention job runs at 03:00 IST (`retention_sweep()`); periods are editable in `retention_settings`.
- Most DPDP obligations apply from 13 May 2027; the system is built to them now.
