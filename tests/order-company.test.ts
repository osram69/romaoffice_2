import test from "node:test";
import assert from "node:assert/strict";
import { orderCompany } from "@/lib/order-company";

test("the orders list shows the company that is buying, marking one still to be incorporated", () => {
  assert.deepEqual(orderCompany({ companyName: " Acme Srl ", companyExists: true }), { name: "Acme Srl", toBeIncorporated: false });
  assert.deepEqual(orderCompany({ companyName: "Nuova Srl", companyExists: false }), { name: "Nuova Srl", toBeIncorporated: true });
});

test("orders with no company data, or saved before the constituted/to-be flag, are not mislabelled", () => {
  assert.deepEqual(orderCompany(null), { name: "", toBeIncorporated: false });
  assert.deepEqual(orderCompany({ companyName: "Vecchia Srl" }), { name: "Vecchia Srl", toBeIncorporated: false });
});
