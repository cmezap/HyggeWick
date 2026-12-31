import { useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, IconButton } from '@/components/ui';
import { saveBookReview, type Book } from '@/features/library/book-repository';
import { useTheme } from '@/hooks/use-theme';
import { Borders, Radii, Spacing, Typography } from '@/theme';

export function BookReview({ book, onSaved }: {
  book: Book; onSaved: (rating: number | null, review: string) => void;
}) {
  const theme = useTheme();
  const [saved, setSaved] = useState({ rating: book.rating ?? null, review: book.review ?? '' });
  const [rating, setRating] = useState(saved.rating);
  const [review, setReview] = useState(saved.review);
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const saveInFlight = useRef(false);
  const dirty = saved.rating !== rating || saved.review !== review.trim();

  const save = async () => {
    if (!dirty || saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    setMessage(null);
    try {
      const text = review.trim();
      await saveBookReview(book.id, rating, text);
      onSaved(rating, text);
      setSaved({ rating, review: text });
      setMessage({ text: 'Reseña guardada.', failed: false });
    } catch {
      setMessage({ text: 'No se pudo guardar la reseña. Inténtalo de nuevo.', failed: true });
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  };

  return <View style={[styles.section, { backgroundColor: theme.navigation, borderColor: theme.divider }]}>
    <View style={styles.heading}>
      <ThemedText type="subtitle" accessibilityRole="header" style={Typography.subtitle}>Tu reseña</ThemedText>
      <Button title={expanded ? 'Ocultar reseña' : saved.review ? 'Editar reseña' : 'Escribir reseña'}
        size="small" variant="ghost" accessibilityState={{ expanded }} onPress={() => setExpanded((value) => !value)} />
    </View>
      <View style={styles.rating}>
        {[1, 2, 3, 4, 5].map((value) => {
          const filled = value <= (rating ?? 0);
          return <IconButton key={value} variant="subtle"
            accessibilityLabel={`Calificar con ${value} ${value === 1 ? 'estrella' : 'estrellas'}`}
            accessibilityState={{ selected: rating === value }} disabled={saving}
            onPress={() => { setRating(rating === value ? null : value); setMessage(null); setExpanded(true); }}
            icon={<ThemedText accessible={false} style={[styles.star, { color: filled ? theme.accent : theme.textMuted }]}>
              {filled ? '★' : '☆'}
            </ThemedText>} />;
        })}
      </View>
    {!expanded && saved.review ? <ThemedText type="small" themeColor="textSecondary" numberOfLines={3}>{saved.review}</ThemedText> : null}
    {expanded ? <>
      <TextInput accessibilityLabel="Reseña personal" multiline maxLength={2000} editable={!saving}
        value={review} onChangeText={(value) => { setReview(value); setMessage(null); }}
        placeholder="¿Qué te pareció el libro?" placeholderTextColor={theme.textMuted}
        style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.backgroundSecondary }]} />
      <View style={styles.actions}>
        {message ? <ThemedText type="small" accessibilityLiveRegion="polite"
          themeColor={message.failed ? 'error' : 'success'}>{message.text}</ThemedText> : null}
        <Button title={saving ? 'Guardando…' : 'Guardar reseña'} variant="secondary" disabled={!dirty || saving} onPress={() => void save()} />
      </View>
    </> : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two, padding: Spacing.three, borderWidth: Borders.subtle, borderRadius: Radii.large },
  heading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  rating: { flexDirection: 'row', flexWrap: 'wrap' },
  input: { ...Typography.body, minHeight: 112, borderRadius: Radii.medium, borderWidth: Borders.subtle, padding: Spacing.three, textAlignVertical: 'top' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: Spacing.two },
  star: { fontSize: 26, lineHeight: 32 },
});
