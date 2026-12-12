import BrightnessAutoIcon from '@mui/icons-material/BrightnessAuto';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import { IconButton, Tooltip } from '@mui/material';
import { nextColorMode, useColorMode, type ColorModePreference } from './colorMode';

const LABELS: Record<ColorModePreference, string> = {
  system: 'Theme: follow system',
  light: 'Theme: light',
  dark: 'Theme: dark',
};

const ICONS: Record<ColorModePreference, React.ReactNode> = {
  system: <BrightnessAutoIcon />,
  light: <LightModeIcon />,
  dark: <DarkModeIcon />,
};

/** Cycles system → light → dark; the choice is remembered in this browser. */
export function ColorModeButton() {
  const { mode, setMode } = useColorMode();
  const next = nextColorMode(mode);
  return (
    <Tooltip title={`${LABELS[mode]} (click for ${next})`}>
      <IconButton
        color="inherit"
        onClick={() => setMode(next)}
        aria-label={`${LABELS[mode]}. Switch to ${next}`}
      >
        {ICONS[mode]}
      </IconButton>
    </Tooltip>
  );
}
