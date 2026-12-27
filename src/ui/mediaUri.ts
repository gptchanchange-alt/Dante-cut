export function mediaDisplayUri(uri: string | null | undefined): string {
  if (!uri) return '';
  if (
    uri.startsWith('file:') ||
    uri.startsWith('content:') ||
    uri.startsWith('blob:') ||
    uri.startsWith('data:') ||
    uri.startsWith('/') ||
    uri.startsWith('web-document') ||
    uri.startsWith('web-cache')
  ) {
    return uri;
  }
  return `file://${uri}`;
}
