import { VisuallyHidden } from '@mantine/core';

export function StatusRegion({ message }: { message: string }) {
  return (
    <VisuallyHidden component="div" role="status" aria-live="polite" aria-atomic="true">
      {message}
    </VisuallyHidden>
  );
}
