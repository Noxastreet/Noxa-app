// Only cache explicitly public, unsigned storage objects in memory.
// Keep the original URL (including its query) as the image identity.
// Unknown, authenticated and signed URLs get no additional Expo Image cache.
export function remoteImageCachePolicy(uri: string): 'memory' | 'none' {
  try {
    const url = new URL(uri);
    return url.protocol === 'https:'
      && url.hostname.endsWith('.supabase.co')
      && !url.username && !url.password && !url.search && !url.hash
      && url.pathname.startsWith('/storage/v1/object/public/')
      ? 'memory' : 'none';
  } catch {
    return 'none';
  }
}
