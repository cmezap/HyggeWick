import * as DocumentPicker from 'expo-document-picker';

import { DocumentStorageError, importPdf } from './document-storage';

export async function pickPdf() {
  const selection = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: false,
    multiple: false,
  });
  if (selection.canceled) return null;

  const file = selection.assets[0];
  if (!file) throw new DocumentStorageError('document_missing', 'No se recibió un archivo del selector. Inténtalo de nuevo.');
  if (file.mimeType && !['application/pdf', 'application/octet-stream'].includes(file.mimeType)) {
    throw new DocumentStorageError('invalid_pdf', 'Selecciona un archivo con formato PDF.');
  }

  const result = await importPdf(file.uri, file.name, file.size);
  return { ...result, fileName: file.name };
}
