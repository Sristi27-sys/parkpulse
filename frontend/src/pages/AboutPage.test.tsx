import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AboutPage from './AboutPage';
import { NEXT_STEPS } from './nextSteps';

describe('AboutPage', () => {
  it("lists what I'd do next", () => {
    render(<AboutPage />);

    const heading = screen.getByRole('heading', { name: "What I'd do next" });
    const list = within(heading.parentElement as HTMLElement).getByRole('list');
    const items = within(list).getAllByRole('listitem');

    expect(items.map((item) => item.textContent)).toEqual(NEXT_STEPS);
  });
});
