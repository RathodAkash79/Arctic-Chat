/**
 * Resolves image URLs.
 * Old /api/media/* proxy URLs are no longer served since S3 storage was removed.
 */
export function resolveImageUrl(url?: string | null): string {
    if (!url) return '';

    // Legacy S3 proxy paths are no longer available
    if (url.startsWith('/api/media/') || url.includes('storage.arcticnodes.io')) {
        return '';
    }

    // Return external/data URLs as-is
    return url;
}
