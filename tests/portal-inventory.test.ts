import { describe, expect, it } from 'vitest';
import { renderPortalReport, scanPortalHtml } from '../src/probe/portal-inventory.ts';

const html = `<!doctype html>
<html><body><form>
  <label for="surname">Surname</label>
  <input id="surname" name="surname" type="text">

  <label>Given name <input name="given_name"></label>

  <input aria-label="Date of birth" name="dob" type="date">

  <span id="email-label">Email address</span>
  <input aria-labelledby="email-label" name="email" type="email">

  <input placeholder="Home telephone" name="home_tel">

  <input name="legacy_ref">

  <input type="text">

  <select name="gender"><option value="f">Female</option></select>

  <textarea name="address"></textarea>

  <input type="hidden" name="token">
  <input type="password" name="secret">
  <input type="file" name="attachment">
  <button type="submit">Submit</button>
</form></body></html>`;

describe('scanPortalHtml', () => {
  it('inventories fillable controls by label strength and kind', () => {
    const inventory = scanPortalHtml(html);
    expect(inventory.fillable.map((c) => [c.kind, c.label, c.labelStrength])).toEqual([
      ['text', 'Surname', 'strong'],
      ['text', 'Given name', 'strong'],
      ['date', 'Date of birth', 'strong'],
      ['email', 'Email address', 'strong'],
      ['text', 'Home telephone', 'weak'],
      ['text', 'legacy_ref', 'weak'],
      ['text', null, 'none'],
      ['select', 'gender', 'weak'],
      ['textarea', 'address', 'weak'],
    ]);
    expect(inventory.strongLabeled).toBe(4);
    expect(inventory.weakLabeled).toBe(4);
    expect(inventory.unlabeled).toBe(1);
    expect(inventory.skipped).toBe(3);
    expect(inventory.byKind).toEqual([
      { kind: 'date', count: 1 },
      { kind: 'email', count: 1 },
      { kind: 'select', count: 1 },
      { kind: 'text', count: 5 },
      { kind: 'textarea', count: 1 },
    ]);
  });

  it('renders one summary row per snapshot', () => {
    const report = renderPortalReport([
      { name: 'sample-form', inventory: scanPortalHtml(html) },
    ]);
    expect(report).toContain('| sample-form | 9 | 4 | 4 | 1 | 44.4% | 3 |');
  });
});
