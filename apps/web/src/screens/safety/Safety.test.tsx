import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { loginAsMe, renderApp } from '@/test-utils';
import { Safety } from './Safety';

async function open() {
  loginAsMe();
  return renderApp(
    <Routes>
      <Route path="/safety" element={<Safety />} />
    </Routes>,
    '/safety',
  );
}

describe('Safety page', () => {
  it('has a title and a short introduction', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Stay safe from scams' })).toBeInTheDocument();
    expect(screen.getByText(/read these five rules/)).toBeInTheDocument();
  });

  it('lists the five rules, each with a title and one plain sentence or two', async () => {
    await open();
    const rules = within(screen.getByRole('list', { name: 'Five safety rules' })).getAllByRole('listitem');
    expect(rules).toHaveLength(5);
    expect(rules.map((li) => within(li).getByRole('heading', { level: 2 }).textContent)).toEqual([
      'Never pay to get a job',
      'Keep secret numbers secret',
      'See it before you pay',
      'Look for the Verified tick',
      'Report and block',
    ]);
    for (const li of rules) expect(li.querySelector('p')?.textContent?.length ?? 0).toBeGreaterThan(20);
  });

  it('says what to do after paying, in the yellow note', async () => {
    await open();
    expect(screen.getByRole('note')).toHaveTextContent('Already paid? Stop paying.');
  });

  it('has a back button, so the person returns to where they were', async () => {
    await open();
    expect(screen.getByRole('button', { name: /back/i })).toBeInTheDocument();
  });
});
