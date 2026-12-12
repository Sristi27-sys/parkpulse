import { Alert, Box, Button, Stack } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { codeFromScan } from './checkInUrl';
import { detectorClass } from './scanSupport';

interface QrScannerProps {
  onCode: (code: string) => void;
  onCancel: () => void;
}

/** Reads a pass with the camera, using the browser's own detector (no extra library). */
export function QrScanner({ onCode, onCancel }: QrScannerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const onCodeRef = useRef(onCode);

  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    const Detector = detectorClass();
    if (!Detector) return;
    const detector = new Detector({ formats: ['qr_code'] });
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(async (media) => {
        if (stopped) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = media;
        const element = video.current;
        if (!element) return;
        element.srcObject = media;
        await element.play();
        timer = setInterval(() => {
          void detector.detect(element).then((codes) => {
            for (const found of codes) {
              const code = codeFromScan(found.rawValue);
              if (code && !stopped) {
                stopped = true;
                onCodeRef.current(code);
                return;
              }
            }
          });
        }, 300);
      })
      .catch(() => setError('Could not open the camera. Allow camera access, or type the code.'));

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <Stack spacing={1.5}>
      {error ? (
        <Alert severity="warning">{error}</Alert>
      ) : (
        <Box
          component="video"
          ref={video}
          muted
          playsInline
          aria-label="Camera preview"
          sx={{ width: '100%', maxWidth: 360, borderRadius: 2, bgcolor: 'common.black' }}
        />
      )}
      <Box>
        <Button onClick={onCancel}>Stop scanning</Button>
      </Box>
    </Stack>
  );
}
