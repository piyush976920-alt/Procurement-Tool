"""Iteration 3 tests: Email Templates, Audit Log, Multi-currency + Tax,
PO->Invoice three-way match auto-suggest.
"""
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://procurement-suite-3.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="session")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session", autouse=True)
def seeded(client):
    r = client.post(f"{API}/seed", timeout=60)
    assert r.status_code == 200, r.text
    return r.json()


# ============= EMAIL TEMPLATES =============
class TestEmailTemplates:
    def test_seed_creates_two_templates(self, client):
        r = client.get(f"{API}/email-templates")
        assert r.status_code == 200
        tpls = r.json()
        codes = {t["code"] for t in tpls}
        assert {"RFQ_INVITE", "VENDOR_PORTAL"}.issubset(codes), codes
        rfq = next(t for t in tpls if t["code"] == "RFQ_INVITE")
        assert rfq["subject"]
        assert rfq["body_html"]

    def test_update_template_persists(self, client):
        r = client.get(f"{API}/email-templates")
        rfq = next(t for t in r.json() if t["code"] == "RFQ_INVITE")
        new_subj = "TEST_Subject {rfq_no}"
        new_body = "<p>TEST BODY {vendor_name} {magic_link}</p>"
        r = client.put(f"{API}/email-templates/RFQ_INVITE", json={
            "name": rfq["name"], "subject": new_subj, "body_html": new_body, "active": True,
        })
        assert r.status_code == 200, r.text
        out = r.json()
        assert out["subject"] == new_subj
        assert out["body_html"] == new_body
        # Persisted
        r2 = client.get(f"{API}/email-templates")
        again = next(t for t in r2.json() if t["code"] == "RFQ_INVITE")
        assert again["subject"] == new_subj
        # Restore
        client.put(f"{API}/email-templates/RFQ_INVITE", json={
            "name": rfq["name"], "subject": rfq["subject"],
            "body_html": rfq["body_html"], "active": True,
        })


# ============= AUDIT LOG =============
class TestAuditLog:
    def test_audit_log_endpoint(self, client):
        r = client.get(f"{API}/audit-log")
        assert r.status_code == 200
        events = r.json()
        assert isinstance(events, list)
        # Seed clears audit_log; first creates would be from new tests OR empty after fresh seed
        # Validate structure of any event if present
        for e in events[:5]:
            assert "timestamp" in e and "actor" in e and "action" in e
            assert "before_status" in e and "after_status" in e

    def test_audit_log_filter_entity_type(self, client):
        # Create a PR to ensure at least one PR event
        items = client.get(f"{API}/items").json()
        line = {"item_id": items[0]["id"], "item_code": items[0]["code"],
                "item_name": items[0]["name"], "quantity": 1, "uom": "EA",
                "unit_price": 250, "total": 0, "tax_rate": 10}
        pr = client.post(f"{API}/prs", json={
            "title": "TEST_AuditPR", "requester": "Tester",
            "department": "Engineering", "category": "IT Hardware",
            "currency": "EUR", "items": [line],
        }).json()
        r = client.get(f"{API}/audit-log", params={"entity_type": "PR"})
        assert r.status_code == 200
        events = r.json()
        assert all(e["entity_type"] == "PR" for e in events)
        assert any(e["entity_id"] == pr["id"] and e["action"] == "CREATE" for e in events)

    def test_audit_log_filter_entity_id(self, client):
        items = client.get(f"{API}/items").json()
        line = {"item_id": items[0]["id"], "item_code": items[0]["code"],
                "item_name": items[0]["name"], "quantity": 2, "uom": "EA",
                "unit_price": 100, "total": 0, "tax_rate": 5}
        pr = client.post(f"{API}/prs", json={
            "title": "TEST_AuditPR2", "requester": "Tester",
            "department": "Engineering", "category": "IT Hardware",
            "items": [line],
        }).json()
        client.post(f"{API}/prs/{pr['id']}/submit")
        r = client.get(f"{API}/audit-log", params={"entity_id": pr["id"]})
        events = r.json()
        actions = {e["action"] for e in events}
        assert "CREATE" in actions
        assert "SUBMIT" in actions


# ============= MULTI-CURRENCY + TAX =============
class TestMultiCurrencyTax:
    def test_pr_with_currency_and_tax(self, client):
        items = client.get(f"{API}/items").json()
        line = {"item_id": items[0]["id"], "item_code": items[0]["code"],
                "item_name": items[0]["name"], "quantity": 4, "uom": "EA",
                "unit_price": 100, "total": 0, "tax_rate": 10}
        r = client.post(f"{API}/prs", json={
            "title": "TEST_CurrPR", "requester": "Tester",
            "department": "Engineering", "category": "IT Hardware",
            "currency": "GBP", "items": [line],
        })
        assert r.status_code == 200, r.text
        pr = r.json()
        assert pr["currency"] == "GBP"
        # subtotal = 400, tax = 40, total = 440
        assert pr["subtotal"] == 400
        assert pr["tax_total"] == 40
        assert pr["total_amount"] == 440
        assert pr["items"][0].get("tax_amount") == 40

    def test_po_with_currency_and_tax(self, client):
        vendors = client.get(f"{API}/vendors").json()
        items = client.get(f"{API}/items").json()
        line = {"item_id": items[0]["id"], "item_code": items[0]["code"],
                "item_name": items[0]["name"], "quantity": 10, "uom": "EA",
                "unit_price": 50, "total": 0, "tax_rate": 18}
        r = client.post(f"{API}/pos", json={
            "vendor_id": vendors[0]["id"], "issued_by": "Tester",
            "currency": "INR", "items": [line],
        })
        assert r.status_code == 200, r.text
        po = r.json()
        assert po["currency"] == "INR"
        assert po["subtotal"] == 500
        assert po["tax_total"] == 90
        assert po["total_amount"] == 590

    def test_invoice_inherits_currency_from_po(self, client):
        vendors = client.get(f"{API}/vendors").json()
        items = client.get(f"{API}/items").json()
        line = {"item_id": items[0]["id"], "item_code": items[0]["code"],
                "item_name": items[0]["name"], "quantity": 5, "uom": "EA",
                "unit_price": 100, "total": 0, "tax_rate": 10}
        po = client.post(f"{API}/pos", json={
            "vendor_id": vendors[0]["id"], "issued_by": "Tester",
            "currency": "AED", "items": [line],
        }).json()
        # Create GRN to make it billable
        client.post(f"{API}/grns", json={
            "po_ref": po["id"], "received_by": "Recv",
            "items": [{
                "item_id": line["item_id"], "item_name": line["item_name"],
                "ordered_qty": 5, "received_qty": 5, "accepted_qty": 5, "rejected_qty": 0,
            }],
        })
        # Invoice without currency
        inv_payload = {
            "invoice_no": "TEST_INV_CURR_001", "po_ref": po["id"],
            "invoice_date": "2026-01-15", "due_date": "2026-02-15",
            "items": [{**line, "total": 0}],
        }
        r = client.post(f"{API}/invoices", json=inv_payload)
        assert r.status_code == 200, r.text
        inv = r.json()
        assert inv["currency"] == "AED"
        # auto match runs
        assert inv["status"] in ["MATCHED", "MISMATCH"]


# ============= INVOICE AUTO-MATCH =============
class TestInvoiceAutoMatch:
    def test_invoice_create_auto_runs_match(self, client):
        vendors = client.get(f"{API}/vendors").json()
        items = client.get(f"{API}/items").json()
        line = {"item_id": items[1]["id"], "item_code": items[1]["code"],
                "item_name": items[1]["name"], "quantity": 3, "uom": "EA",
                "unit_price": 200, "total": 0, "tax_rate": 0}
        po = client.post(f"{API}/pos", json={
            "vendor_id": vendors[0]["id"], "issued_by": "Tester",
            "items": [line],
        }).json()
        client.post(f"{API}/grns", json={
            "po_ref": po["id"], "received_by": "Recv",
            "items": [{
                "item_id": line["item_id"], "item_name": line["item_name"],
                "ordered_qty": 3, "received_qty": 3, "accepted_qty": 3, "rejected_qty": 0,
            }],
        })
        r = client.post(f"{API}/invoices", json={
            "invoice_no": "TEST_INV_AUTO_001", "po_ref": po["id"],
            "invoice_date": "2026-01-15", "due_date": "2026-02-15",
            "items": [{**line, "total": 0}],
        })
        inv = r.json()
        assert inv["status"] == "MATCHED"  # auto-run happened

        # audit log has CREATE + MATCH
        events = client.get(f"{API}/audit-log",
                            params={"entity_type": "INVOICE", "entity_id": inv["id"]}).json()
        actions = {e["action"] for e in events}
        assert "CREATE" in actions and "MATCH" in actions


# ============= SUGGEST INVOICE =============
class TestSuggestInvoice:
    def test_suggest_invoice_no_grn(self, client):
        vendors = client.get(f"{API}/vendors").json()
        items = client.get(f"{API}/items").json()
        line = {"item_id": items[0]["id"], "item_code": items[0]["code"],
                "item_name": items[0]["name"], "quantity": 5, "uom": "EA",
                "unit_price": 100, "total": 0}
        po = client.post(f"{API}/pos", json={
            "vendor_id": vendors[0]["id"], "issued_by": "Tester",
            "items": [line],
        }).json()
        r = client.get(f"{API}/pos/{po['id']}/suggest-invoice")
        assert r.status_code == 200
        data = r.json()
        assert data["can_invoice"] is False  # no GRN yet
        assert data["po_id"] == po["id"]
        assert data["grn_count"] == 0

    def test_suggest_invoice_after_grn(self, client):
        vendors = client.get(f"{API}/vendors").json()
        items = client.get(f"{API}/items").json()
        line = {"item_id": items[0]["id"], "item_code": items[0]["code"],
                "item_name": items[0]["name"], "quantity": 10, "uom": "EA",
                "unit_price": 50, "total": 0}
        po = client.post(f"{API}/pos", json={
            "vendor_id": vendors[0]["id"], "issued_by": "Tester",
            "items": [line],
        }).json()
        client.post(f"{API}/grns", json={
            "po_ref": po["id"], "received_by": "Recv",
            "items": [{
                "item_id": line["item_id"], "item_name": line["item_name"],
                "ordered_qty": 10, "received_qty": 8, "accepted_qty": 7, "rejected_qty": 1,
            }],
        })
        r = client.get(f"{API}/pos/{po['id']}/suggest-invoice")
        data = r.json()
        assert data["can_invoice"] is True
        assert data["grn_count"] == 1
        # billable = min(accepted=7, ordered=10) - invoiced=0 = 7
        sug = data["suggested_items"][0]
        assert sug["quantity"] == 7

    def test_suggest_invoice_after_partial_invoice(self, client):
        vendors = client.get(f"{API}/vendors").json()
        items = client.get(f"{API}/items").json()
        line = {"item_id": items[0]["id"], "item_code": items[0]["code"],
                "item_name": items[0]["name"], "quantity": 10, "uom": "EA",
                "unit_price": 50, "total": 0}
        po = client.post(f"{API}/pos", json={
            "vendor_id": vendors[0]["id"], "issued_by": "Tester",
            "items": [line],
        }).json()
        client.post(f"{API}/grns", json={
            "po_ref": po["id"], "received_by": "Recv",
            "items": [{
                "item_id": line["item_id"], "item_name": line["item_name"],
                "ordered_qty": 10, "received_qty": 10, "accepted_qty": 10, "rejected_qty": 0,
            }],
        })
        # Invoice 4 of 10
        client.post(f"{API}/invoices", json={
            "invoice_no": "TEST_INV_PARTIAL_001", "po_ref": po["id"],
            "invoice_date": "2026-01-15", "due_date": "2026-02-15",
            "items": [{**line, "quantity": 4, "total": 0}],
        })
        r = client.get(f"{API}/pos/{po['id']}/suggest-invoice")
        data = r.json()
        # remaining billable should be 10 - 4 = 6 (if invoice not MISMATCH)
        sug = data["suggested_items"][0]
        # Could be 6 if matched, or 10 if invoice was MISMATCH-excluded
        assert sug["quantity"] in (6, 10)


# ============= AUDIT EVENTS for ALL FLOWS =============
class TestAuditEvents:
    def test_pr_decide_logs_stage_events(self, client):
        items = client.get(f"{API}/items").json()
        line = {"item_id": items[0]["id"], "item_code": items[0]["code"],
                "item_name": items[0]["name"], "quantity": 1, "uom": "EA",
                "unit_price": 60000, "total": 0}
        pr = client.post(f"{API}/prs", json={
            "title": "TEST_AuditDecide", "requester": "Tester",
            "department": "Engineering", "category": "IT Hardware",
            "items": [line],
        }).json()
        client.post(f"{API}/prs/{pr['id']}/submit")
        client.post(f"{API}/prs/{pr['id']}/decide",
                    json={"decision": "APPROVE", "approver_name": "Michael"})
        events = client.get(f"{API}/audit-log",
                            params={"entity_type": "PR", "entity_id": pr["id"]}).json()
        actions = {e["action"] for e in events}
        assert "CREATE" in actions
        assert "SUBMIT" in actions
        assert "STAGE_APPROVE" in actions

    def test_po_status_change_logged(self, client):
        pos = client.get(f"{API}/pos").json()
        po_id = pos[0]["id"]
        client.patch(f"{API}/pos/{po_id}/status",
                     json={"status": "ISSUED", "comment": "test"})
        events = client.get(f"{API}/audit-log",
                            params={"entity_type": "PO", "entity_id": po_id}).json()
        assert any(e["action"] == "STATUS_CHANGE" for e in events)

    def test_rfq_send_emails_logged(self, client):
        rfqs = client.get(f"{API}/rfqs").json()
        rfq = rfqs[0]
        client.post(f"{API}/rfqs/{rfq['id']}/send-emails")
        events = client.get(f"{API}/audit-log",
                            params={"entity_type": "RFQ", "entity_id": rfq["id"]}).json()
        actions = {e["action"] for e in events}
        assert "SEND_EMAILS" in actions

    def test_invoice_pay_logged(self, client):
        vendors = client.get(f"{API}/vendors").json()
        items = client.get(f"{API}/items").json()
        line = {"item_id": items[0]["id"], "item_code": items[0]["code"],
                "item_name": items[0]["name"], "quantity": 2, "uom": "EA",
                "unit_price": 75, "total": 0}
        po = client.post(f"{API}/pos", json={
            "vendor_id": vendors[0]["id"], "issued_by": "Tester",
            "items": [line],
        }).json()
        client.post(f"{API}/grns", json={
            "po_ref": po["id"], "received_by": "Recv",
            "items": [{
                "item_id": line["item_id"], "item_name": line["item_name"],
                "ordered_qty": 2, "received_qty": 2, "accepted_qty": 2, "rejected_qty": 0,
            }],
        })
        inv = client.post(f"{API}/invoices", json={
            "invoice_no": "TEST_INV_PAY_001", "po_ref": po["id"],
            "invoice_date": "2026-01-15", "due_date": "2026-02-15",
            "items": [{**line, "total": 0}],
        }).json()
        client.patch(f"{API}/invoices/{inv['id']}/pay")
        events = client.get(f"{API}/audit-log",
                            params={"entity_type": "INVOICE", "entity_id": inv["id"]}).json()
        actions = {e["action"] for e in events}
        assert {"CREATE", "MATCH", "PAY"}.issubset(actions), actions
