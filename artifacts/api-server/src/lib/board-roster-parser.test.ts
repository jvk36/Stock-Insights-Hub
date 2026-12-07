import test from "node:test";
import assert from "node:assert/strict";
import { parseFilingBoardRoster, parseOfficialBoardRoster } from "./board-roster-parser";
import { officialUrl, isPublicAddress } from "./official-board-source";

test("IPO table retains explicitly named directors without requiring Director Since", () => {
  const html = `<table>
    <tr><td>Name</td><td></td><td>Age</td><td></td><td>Position(s)</td></tr>
    <tr><td>Executive Officers:</td></tr>
    <tr><td>Dario Amodei</td><td></td><td>43</td><td></td><td>Chief Executive Officer, Co-Founder, and Director</td></tr>
    <tr><td>Krishna Rao</td><td></td><td>43</td><td></td><td>Chief Financial Officer</td></tr>
    <tr><td>Non-Employee Directors:</td></tr>
    <tr><td>Reed Hastings(1)(2)(6)</td><td></td><td>66</td><td></td><td>Director</td></tr>
    </table>`;
  const members = parseFilingBoardRoster(html);
  assert.deepEqual(members.map(m => m.name), ["Dario Amodei", "Reed Hastings"]);
  assert.equal(members[0].isFounder, true);
  assert.equal(members[1].age, 66);
  for (const m of members) {
    assert.equal(m.directorSince, null);
    assert.equal(m.isIndependent, null);
    assert.equal(m.upForElection, false);
    assert.equal(m.electionYear, null);
  }
});

test("SpaceX-style IPO table removes dot leaders without promoting the CFO", () => {
  const members = parseFilingBoardRoster(`<table>
    <tr><td>Name</td><td>Age</td><td>Position</td></tr>
    <tr><td>Elon Musk ......................</td><td>54</td><td>Chief Executive Officer, Chief Technical Officer and Chairman of the Board</td></tr>
    <tr><td>Bret Johnsen ...................</td><td>57</td><td>Chief Financial Officer</td></tr>
    <tr><td>Gwynne Shotwell ...........</td><td>62</td><td>President, Chief Operating Officer and Director</td></tr>
    </table>`);
  assert.deepEqual(members.map(m => m.name), ["Elon Musk", "Gwynne Shotwell"]);
});

test("annual-report board tables can supply reported tenure without inventing elections", () => {
  const [m] = parseFilingBoardRoster(`<table><tr><th>Name</th><th>Age</th><th>Director Since</th></tr>
    <tr><td>Jane Smith</td><td>56</td><td>2019</td></tr></table>`);
  assert.equal(m.directorSince, 2019);
  assert.equal(m.electionYear, null);
});

test("job titles for engineering directors do not imply board membership", () => {
  assert.deepEqual(parseFilingBoardRoster(`<table><tr><th>Name</th><th>Position</th></tr>
    <tr><td>Jane Smith</td><td>Director of Engineering</td></tr></table>`), []);
});

test("official board section excludes executives, trustees and other governance groups", () => {
  const html = `<h2>Executives</h2><p>Krishna Rao</p>
    <div><h3>Anthropic Board of Directors</h3><div>
    <p>Dario Amodei</p><p>Daniela Amodei</p><p>Yasmin Razavi</p><p>Reed Hastings</p><p>Chris Liddell</p><p>Vas Narasimhan</p>
    </div></div><h3>LTBT Trustees</h3><p>Neil Buddy Shah</p><p>Dr. Ben Bernanke</p>`;
  const members = parseOfficialBoardRoster(html);
  assert.equal(members.length, 6);
  assert.equal(members.some(m => /Rao|Shah|Bernanke/.test(m.name)), false);
  assert.equal(members[0].age, null);
});

test("official profile headings are scoped to the board, not committee composition", () => {
  assert.deepEqual(parseOfficialBoardRoster(`<h2>Board of Directors</h2><h3>Jane Smith</h3><p>Learn More</p>
    <h3>John Adams</h3><p>See bio</p><h2>Committee Composition</h2><p>William Other</p>`).map(m => m.name),
  ["Jane Smith", "John Adams"]);
  assert.deepEqual(parseOfficialBoardRoster("<h2>Executive Leadership</h2><p>Jane Smith</p>"), []);
  assert.deepEqual(parseOfficialBoardRoster("<title>Just a moment...</title>"), []);
});

test("official source discovery cannot leave the company domain or target local services", () => {
  assert.ok(officialUrl("https://investor.anthropic.com/leadership-governance/default.aspx", "anthropic.com"));
  for (const url of ["http://anthropic.com/", "https://evil.com/", "https://anthropic.com.evil.com/",
    "https://anthropic.com:8080/", "https://user:pass@anthropic.com/", "https://127.0.0.1/"]) {
    assert.equal(officialUrl(url, "anthropic.com"), null);
  }
});

test("network guard allows public DNS results but rejects local and mapped addresses", () => {
  assert.equal(isPublicAddress("160.79.104.10"), true);
  assert.equal(isPublicAddress("2607:6bc0::10"), true);
  for (const address of ["127.0.0.1", "10.0.0.2", "169.254.169.254", "172.16.1.1",
    "192.168.0.1", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1"]) {
    assert.equal(isPublicAddress(address), false, address);
  }
});
