import { PdfView } from '@kishannareshpal/expo-pdf';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';

export function PdfPageCountProbe({ uri, onCount }: { uri: string; onCount: (total: number) => void }) {
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    const timeout = setTimeout(() => setFinished(true), 8000);
    return () => clearTimeout(timeout);
  }, []);

  if (finished || Platform.OS === 'web') return null;
  return <PdfView uri={uri} fitMode="width" style={styles.probe}
    onLoadComplete={({ pageCount }) => {
      setFinished(true);
      if (Number.isSafeInteger(pageCount) && pageCount > 0) onCount(pageCount);
    }}
    onError={() => setFinished(true)} />;
}

const styles = StyleSheet.create({
  probe: { position: 'absolute', width: 16, height: 24, opacity: 0 },
});
