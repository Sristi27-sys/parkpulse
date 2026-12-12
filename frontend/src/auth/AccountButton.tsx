import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import {
  Avatar,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
} from '@mui/material';
import { useState } from 'react';
import { Link } from 'react-router';
import { parkpulseApi } from '../api/parkpulseApi';
import { useAppDispatch } from '../app/hooks';
import { AuthDialog } from './AuthDialog';
import { signedOut } from './authSlice';
import { useSession } from './useSession';

/** "Sign in" for guests; an avatar with the account menu once signed in. */
export function AccountButton() {
  const session = useSession();
  const dispatch = useAppDispatch();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

  if (!session) {
    return (
      <>
        <Button
          color="inherit"
          startIcon={<AccountCircleIcon />}
          onClick={() => setDialogOpen(true)}
          aria-label="Sign in"
          sx={{
            whiteSpace: 'nowrap',
            minWidth: 0,
            '& .MuiButton-startIcon': { mr: { xs: 0, sm: 1 } },
          }}
        >
          {/* Icon only on phones, where the app bar is tight. */}
          <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
            Sign in
          </Box>
        </Button>
        <AuthDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
      </>
    );
  }

  const { user } = session;
  const signOut = () => {
    setMenuAnchor(null);
    dispatch(signedOut());
    dispatch(parkpulseApi.util.invalidateTags(['Reservations']));
  };

  return (
    <>
      <Tooltip title={`Signed in as ${user.displayName}`}>
        <IconButton
          color="inherit"
          onClick={(e) => setMenuAnchor(e.currentTarget)}
          aria-label={`Account menu for ${user.displayName}`}
        >
          <Avatar sx={{ width: 30, height: 30, fontSize: 15, bgcolor: 'secondary.main' }}>
            {user.displayName.charAt(0).toUpperCase()}
          </Avatar>
        </IconButton>
      </Tooltip>
      <Menu anchorEl={menuAnchor} open={menuAnchor !== null} onClose={() => setMenuAnchor(null)}>
        <MenuItem disabled sx={{ opacity: '1 !important' }}>
          <ListItemText primary={user.displayName} secondary={user.email} />
          {user.role === 'ADMIN' && <Chip size="small" label="Admin" sx={{ ml: 1 }} />}
        </MenuItem>
        <Divider />
        <MenuItem component={Link} to="/reservations" onClick={() => setMenuAnchor(null)}>
          My reservations
        </MenuItem>
        <MenuItem onClick={signOut}>Sign out</MenuItem>
      </Menu>
    </>
  );
}
