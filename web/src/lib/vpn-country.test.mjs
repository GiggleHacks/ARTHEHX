import { vpnCountryFromName } from "./vpn-country.ts";
import assert from "node:assert/strict";
import test from "node:test";

test("a country code token names the country", () => {
  assert.equal(vpnCountryFromName("us-nyc-2.conf")?.code, "us");
  assert.equal(vpnCountryFromName("de_frankfurt")?.code, "de");
  assert.equal(vpnCountryFromName("wg.nl.1.conf")?.code, "nl");
});

test("a spelled country name wins for provider-style names", () => {
  assert.equal(vpnCountryFromName("Netherlands-Amsterdam.conf")?.code, "nl");
  assert.equal(vpnCountryFromName("germany berlin 03")?.code, "de");
  assert.equal(vpnCountryFromName("United Kingdom London")?.code, "gb");
  assert.equal(vpnCountryFromName("USA East")?.code, "us");
});

test("a city alone is enough", () => {
  assert.equal(vpnCountryFromName("tokyo-1.conf")?.code, "jp");
  assert.equal(vpnCountryFromName("Amsterdam")?.code, "nl");
});

test("Brunei is recognised from the BN token", () => {
  assert.equal(vpnCountryFromName("wg-BN-2.conf")?.code, "bn");
  assert.equal(vpnCountryFromName("brunei")?.code, "bn");
});

test("an unrecognisable name returns nothing instead of a guess", () => {
  assert.equal(vpnCountryFromName("wg0.conf"), null);
  assert.equal(vpnCountryFromName("server1"), null);
});

test("a code must be a whole token", () => {
  // "is" inside "istanbul" would otherwise win over the city.
  assert.equal(vpnCountryFromName("istanbul-fast")?.code, "tr");
});
