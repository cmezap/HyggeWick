import { Image } from 'expo-image';
import { createContext, useContext, useLayoutEffect, useRef, type ComponentProps } from 'react';

// The widget records a non-interactive copy of the same shelf. Track local artwork
// there only, including replacement covers mounted after a failed image load.
export const PendingArtwork = createContext<Set<symbol> | null>(null);

export function ShelfImage(props: ComponentProps<typeof Image>) {
  const pending = useContext(PendingArtwork);
  return pending ? <TrackedImage {...props} pending={pending} /> : <Image {...props} />;
}

function TrackedImage({ pending, ...props }: ComponentProps<typeof Image> & { pending: Set<symbol> }) {
  const id = useRef(Symbol());
  useLayoutEffect(() => {
    const token = id.current;
    pending.add(token);
    return () => { pending.delete(token); };
  }, [pending]);
  return <Image {...props} onLoadEnd={() => {
    pending.delete(id.current);
    props.onLoadEnd?.();
  }} />;
}
