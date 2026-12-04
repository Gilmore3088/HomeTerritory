import assert from "node:assert/strict";
import { test } from "node:test";
import { inviteFromSearch, inviteLink, parseInviteCode } from "../lib/invite.ts";

test("parseInviteCode accepts a pasted code in any case and rejects junk", () => {
  assert.equal(parseInviteCode(" ab12cd34 "), "AB12CD34");
  assert.equal(parseInviteCode("AB12CD3"), null);
  assert.equal(parseInviteCode("AB12-CD34"), null);
  assert.equal(parseInviteCode("<script>"), null);
  assert.equal(parseInviteCode(null), null);
});

test("an invite link round-trips through the query string", () => {
  const link = inviteLink("https://example.com/", "AB12CD34");
  assert.equal(link, "https://example.com/?join=AB12CD34");
  assert.equal(inviteFromSearch(new URL(link).search), "AB12CD34");
  assert.equal(inviteFromSearch("?join=nope"), null);
  assert.equal(inviteFromSearch(""), null);
});
