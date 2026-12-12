import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { ColorModeButton } from './ColorModeButton';
import {
  ColorModeContext,
  nextColorMode,
  readColorMode,
  saveColorMode,
  type ColorModePreference,
} from './colorMode';

describe('colour mode preference', () => {
  beforeEach(() => localStorage.clear());

  it('defaults to following the system and ignores junk in storage', () => {
    expect(readColorMode()).toBe('system');
    localStorage.setItem('parkpulse.colorMode', 'purple');
    expect(readColorMode()).toBe('system');
  });

  it('remembers the choice', () => {
    saveColorMode('dark');
    expect(readColorMode()).toBe('dark');
  });

  it('cycles system, light, dark', () => {
    expect(nextColorMode('system')).toBe('light');
    expect(nextColorMode('light')).toBe('dark');
    expect(nextColorMode('dark')).toBe('system');
  });

  it('the app bar button steps through the modes', async () => {
    function Harness() {
      const [mode, setMode] = useState<ColorModePreference>('system');
      return (
        <ColorModeContext value={{ mode, setMode }}>
          <ColorModeButton />
        </ColorModeContext>
      );
    }
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: /follow system/ }));
    await user.click(screen.getByRole('button', { name: /Theme: light/ }));
    expect(screen.getByRole('button', { name: /Theme: dark/ })).toBeInTheDocument();
  });
});
