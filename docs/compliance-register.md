# Compliance register — v0.1 (30 Nov 2026)

Status key: **Built** = enforced in code and tested · **Partial** = built but needs a human step · **Open** = needs a decision, a document or a professional.

## A. Data protection (DPDP Act 2023; DPDP Rules 2025 — most obligations in force 13 May 2027)

| # | Requirement | Status | How |
|---|---|---|---|
| A1 | Itemised notice before consent | Partial | `consent_notices` with versions; texts are **drafts** pending legal review |
| A2 | Consent specific to purpose | Built | Separate purposes: `coaching_core`, `health_disclosure` (photos and testimonials reserved) |
| A3 | Proof of consent | Built | Evidence reference required for staff-recorded consent; in-app consent only by the client; records immutable |
| A4 | Withdrawal as easy as giving; consequences | Built | One action; health data deleted at once; coaching withdrawal ends enrolment, archives plans, opens an erasure request |
| A5 | Data minimisation | Partial | Health sections optional and separately consented; review whether every intake field is needed |
| A6 | Access control | Built | Row-level security on every table; coach sees own clients; admin cannot read health disclosures; 30 tests pass |
| A7 | Security safeguards (Rule 6): encryption, access control, logs, backups | Partial | Supabase encrypts at rest and in transit; audit log built. **Open:** backups/PITR plan, log retention ≥ 1 year, MFA for staff |
| A8 | Breach intimation (Rule 7): Board and affected people; detailed report within 72 h | Open | Needs a written breach procedure and owner |
| A9 | Rights: access, correction, erasure, grievance, nomination | Partial | `data_requests` register + admin screen. **Open:** grievance officer contact, response timelines, export function |
| A10 | Processor contract | Open | Supabase DPA to be accepted; WhatsApp/payment providers later |
| A11 | Data location | Built | Mumbai region (ap-south-1) |
| A12 | Children's data | Built | Adults only: intake age ≥ 18 and safety screen confirmation |
| A13 | Retention period | Built | 12 months after last activity of an ended programme; sealed copy 1 year; audit log 400 days — see retention-policy.md (needs legal review) |

## B. Health and safety

| # | Requirement | Status | How |
|---|---|---|---|
| B1 | Energy floors | Built | 1200 kcal (women) / 1500 kcal (men) — AHA/ACC/TOS 2013 |
| B2 | Maximum deficit | Built | 750 kcal/day — AHA/ACC/TOS 2013 |
| B3 | Protein minimum | Built | 0.83 g/kg/day — ICMR-NIN 2020 RDA |
| B4 | Rapid-loss monitoring | Built | Triage flag above 1 kg/week (NHLBI 1998) |
| B5 | Medical screen before any plan | Built | 7 questions; publishing blocked until a doctor's clearance is documented |
| B6 | No medical services | Built | No lab uploads; health disclosures not interpreted; disclaimers on every screen |
| B7 | Coach approval of everything a client receives | Built | Recipes and plans need approval; approved items locked |
| B8 | Eating-disorder safeguard | Partial | Screen question blocks publishing pending clearance. **Open:** referral pathway and wording reviewed by a clinician |

## C. Data accuracy and references

| # | Item | Status |
|---|---|---|
| C1 | Every number cites a source | Built (sources table, links in app) |
| C2 | ICMR-NIN 2020 energy method reproduces the published reference values within 0.5% | Built (tests) |
| C3 | Food data checked against the printed IFCT 2017 | Built: 444 of 542 entries' proximates and a mineral sample checked; paneer and lemon juice corrected; chicken leg energy flagged as a likely printing error — see data-verification.md |
| C4 | IFCT 2017 licence for commercial use | Open — permission being requested from ICMR-NIN; testing only until then |
| C5 | Activity MET values | Partial: 69 entries copied from the 2024 Compendium; `verified_against_source` is false until a person checks each against the PDF |
| C6 | Recipe nutrition score method | Built: Index of Nutritional Quality (Hansen, Wyse & Sorenson 1979) against ICMR-NIN 2020 RDAs and EERs, separately for the reference Indian woman and man |
| C7 | Cooking losses and added salt | Disclosed as not modelled |

## D. Advertising and consumer law (current website — outside this app, flagged earlier)

Substantiate "1,630+ transformations" and "7+ years"; reword "guarantee"; define refund conditions; written consent for client photos; Meta weight-loss ad rules (18+ targeting; before/after restrictions); medical disclaimer for PCOS mention.
