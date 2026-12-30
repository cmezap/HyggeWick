import { Image } from 'expo-image';
import { createContext, useContext, useLayoutEffect, useRef, type ComponentProps } from 'react';

// Both the library and widget wait for artwork, including fallback covers.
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
