import CameraAltIcon from '@mui/icons-material/CameraAlt';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { PLATE_PATTERN } from '../reservations/validation';
import { prepare, readPlate } from './plateOcr';

interface PlateScanButtonProps {
  onPlate: (plate: string) => void;
  /** An icon inside a text field (default), or a labelled button. */
  variant?: 'icon' | 'button';
  label?: string;
}

/** A camera button for a plate field: point the phone at the plate (or pick a photo) to fill it. */
export function PlateScanButton({
  onPlate,
  variant = 'icon',
  label = 'Scan plate',
}: PlateScanButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {variant === 'icon' ? (
        <Tooltip title={label}>
          <IconButton aria-label={label} edge="end" onClick={() => setOpen(true)}>
            <CameraAltIcon />
          </IconButton>
        </Tooltip>
      ) : (
        <Button startIcon={<CameraAltIcon />} onClick={() => setOpen(true)}>
          {label}
        </Button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="xs">
        {open && (
          <PlateScanner
            onClose={() => setOpen(false)}
            onPlate={(plate) => {
              setOpen(false);
              onPlate(plate);
            }}
          />
        )}
      </Dialog>
    </>
  );
}

function hasCamera(): boolean {
  return typeof navigator.mediaDevices?.getUserMedia === 'function';
}

/** Share of the frame the guide box covers, and a plate's shape (about 4.5 : 1). */
const GUIDE_WIDTH = 0.8;
const GUIDE_RATIO = 4.5;

type State =
  | { kind: 'idle' }
  | { kind: 'reading' }
  | { kind: 'read'; plate: string; found: boolean }
  | { kind: 'failed'; message: string };

function PlateScanner({
  onClose,
  onPlate,
}: {
  onClose: () => void;
  onPlate: (plate: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<'starting' | 'on' | 'none'>(() =>
    hasCamera() ? 'starting' : 'none',
  );
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [value, setValue] = useState('');

  useEffect(() => {
    if (!hasCamera()) return;
    let stream: MediaStream | null = null;
    let stopped = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } }, audio: false })
      .then(async (media) => {
        if (stopped) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = media;
        if (!video.current) return;
        video.current.srcObject = media;
        await video.current.play();
        setCamera('on');
      })
      .catch(() => setCamera('none'));
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const read = async (image: HTMLCanvasElement) => {
    setState({ kind: 'reading' });
    try {
      const result = await readPlate(image);
      const plate = result.plate ?? result.text.replace(/[^A-Z0-9 ]/gi, '').slice(0, 16);
      setValue(plate.toUpperCase());
      setState({ kind: 'read', plate, found: result.plate !== null });
    } catch {
      setState({
        kind: 'failed',
        message: 'The plate reader could not start. Type the plate instead.',
      });
    }
  };

  /** The part of the frame inside the guide box. */
  const capture = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const w = v.videoWidth * GUIDE_WIDTH;
    const h = Math.min(v.videoHeight, (w / GUIDE_RATIO) * 1.4);
    const crop = document.createElement('canvas');
    crop.width = w;
    crop.height = h;
    crop
      .getContext('2d')!
      .drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, w, h);
    void read(prepare(crop, w, h));
  };

  const fromPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      void read(prepare(img, img.naturalWidth, img.naturalHeight));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setState({ kind: 'failed', message: 'That file is not a picture this browser can open.' });
    };
    img.src = url;
  };

  const valid = PLATE_PATTERN.test(value);

  return (
    <>
      <DialogTitle>Scan number plate</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {camera !== 'none' && (
            <Box
              sx={{
                position: 'relative',
                borderRadius: 2,
                overflow: 'hidden',
                bgcolor: 'common.black',
              }}
            >
              <Box
                component="video"
                ref={video}
                muted
                playsInline
                aria-label="Camera preview"
                sx={{ display: 'block', width: '100%' }}
              />
              <Box
                aria-hidden="true"
                sx={{
                  position: 'absolute',
                  left: `${((1 - GUIDE_WIDTH) / 2) * 100}%`,
                  width: `${GUIDE_WIDTH * 100}%`,
                  top: '50%',
                  aspectRatio: `${GUIDE_RATIO}`,
                  transform: 'translateY(-50%)',
                  border: '3px solid',
                  borderColor: 'warning.light',
                  borderRadius: 1,
                  boxShadow: '0 0 0 2000px rgba(0,0,0,0.35)',
                }}
              />
            </Box>
          )}
          <Typography variant="body2" color="text.secondary">
            {camera === 'none'
              ? 'No camera here: pick a photo of the plate instead.'
              : 'Fit the plate inside the box, then read it.'}{' '}
            The picture stays on this device.
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {camera !== 'none' && (
              <Button
                variant="contained"
                disabled={camera !== 'on' || state.kind === 'reading'}
                onClick={capture}
              >
                Read plate
              </Button>
            )}
            <Button component="label" variant="outlined" disabled={state.kind === 'reading'}>
              Use a photo
              <input
                hidden
                type="file"
                accept="image/*"
                capture="environment"
                onChange={fromPhoto}
              />
            </Button>
          </Box>
          {state.kind === 'reading' && (
            <Box>
              <LinearProgress />
              <Typography variant="caption" color="text.secondary">
                Reading… the first scan also loads the reader (about 7 MB, once).
              </Typography>
            </Box>
          )}
          {state.kind === 'failed' && <Alert severity="warning">{state.message}</Alert>}
          {state.kind === 'read' && (
            <>
              {!state.found && (
                <Alert severity="info">
                  No plate found. Check what was read, try again closer, or type it.
                </Alert>
              )}
              <TextField
                label="Plate read"
                value={value}
                onChange={(e) => setValue(e.target.value.toUpperCase())}
                error={!valid}
                helperText={
                  valid ? 'Correct it if needed' : '4–16 letters, digits, spaces or hyphens'
                }
              />
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={state.kind !== 'read' || !valid}
          onClick={() => onPlate(value.trim())}
        >
          Use this plate
        </Button>
      </DialogActions>
    </>
  );
}
