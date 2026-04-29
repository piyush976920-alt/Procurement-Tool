# PROCURIA — Procurement Suite

## Original Problem Statement
"Prepare a full stack procurement tool which has all MR, PR, PO, RFQ, receipts. Note include all the concepts that a procurement tool should have. And build it in React."

## User Choices
- **Auth**: Skipped — direct role-based access (no password)
- **Roles**: Admin + Requester + Approver + Procurement Officer + Vendor
- **AI**: Yes (GPT-5.1 via Emergent LLM Universal Key)
- **Theme**: Light, professional aesthetic (Swiss / High-Contrast archetype)

## Architecture
- **Backend**: FastAPI + MongoDB (motor async driver)
- **Frontend**: React 19 + React Router v7 + Tailwind + shadcn/ui + Recharts + Phosphor Icons
- **Fonts**: Bricolage Grotesque (display) + IBM Plex Sans (body) + IBM Plex Mono (monospace)
- **AI**: emergentintegrations LlmChat with `openai/gpt-5.1`

## Core Modules Implemented
- **Item Master** — CRUD with category, UoM, unit price, stock
- **Vendor Directory** — CRUD with rating, category, contact info, ACTIVE/INACTIVE status
- **Material Requisition (MR)** — DRAFT → SUBMITTED → APPROVED/REJECTED → CONVERTED, line-items
- **Purchase Requisition (PR)** — Workflow with mr_ref linking, total_amount, approval comment
- **Request for Quotation (RFQ)** — Multi-vendor invite, side-by-side quote comparison with lowest-price highlight, award & create-PO
- **Purchase Order (PO)** — Full workflow (DRAFT/APPROVED/SENT/PARTIALLY_RECEIVED/RECEIVED), payment terms, delivery details
- **Goods Receipt Note (GRN)** — Multi-line receive against PO, accepted/rejected qty, condition, auto-updates PO status
- **Reports** — Spend by category, top vendors, monthly PO trend, vendor performance table
- **AI Co-Pilot** — Floating chat panel for vendor selection, RFQ analysis, best practices

## Document Numbering
Atomic counters via MongoDB: `MR-XXXX`, `PR-XXXX`, `RFQ-XXXX`, `PO-XXXX`, `GRN-XXXX`

## Implementation Status (Feb 2026)
- ✅ Backend (server.py): all CRUD + workflow + dashboard + AI endpoints — 100% pytest pass (28/28)
- ✅ Frontend: 22 pages, role-based sidebar, light Swiss design
- ✅ Auto-seed on first load (8 items, 5 vendors, 4 approval rules, 3 budgets, sample MR/PR/RFQ/PO with quotes)

## Iteration 2 (Feb 2026) — Enhancements
- ✅ **Resend Email + Vendor Magic Link**: `/api/rfqs/{id}/send-emails` sends invitations with tokenized links; `/vendor-portal?token=…` public route; vendor verifies, sees own RFQs, submits quotes
- ✅ **Configurable Approval Matrix**: Admin CRUD at `/approval-matrix`; rules support scope (ALL/DEPARTMENT/CATEGORY), amount range, multi-stage (Approver/Department Head/Finance/CFO/etc); PR `/submit` auto-builds pipeline; `/decide` advances stages
- ✅ **Budgets**: Admin CRUD at `/budgets`; scope (Department/Cost Center/Category) × period (Monthly/Quarterly/Yearly); utilization computed from POs; PR creation populates `budget_check`; banner on PR detail shows within/exceeds budget
- ✅ **Three-way Matching**: Invoice entity with `/match` endpoint cross-references PO ↔ GRN ↔ Invoice with configurable tolerance; line-level + total-level variance reporting
- ✅ **PDF Export**: Server-side reportlab generates branded PO and GRN PDFs at `/api/pos/{id}/pdf` and `/api/grns/{id}/pdf`

## Known Minor Items (P2)
- AI panel UI: minor visual race in automation test (works in real browser)
- Single-vendor pie chart cosmetic overflow on Dashboard
- Status PATCH endpoints lack enum validation server-side

## Backlog (Prioritized)
- **P1**: Email RFQ to vendors, PDF export of PO/GRN, bulk CSV import for items
- **P2**: Advanced approval matrix (multi-level by amount), vendor self-service portal with login, contract management
- **P2**: Budgets & cost-center tracking, three-way matching (PO ↔ GRN ↔ Invoice)
- **P3**: Mobile-responsive variants, audit log UI, blanket POs

## Demo Data Reset
`POST /api/seed` — clears and reseeds all collections.
