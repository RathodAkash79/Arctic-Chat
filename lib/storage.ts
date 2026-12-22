/**
 * ARCTIC CHAT v2 — Storage Adapter
 *
 * Media uploads are currently disabled (external S3 storage removed).
 * Implement this interface when connecting Supabase Storage or Cloudflare R2.
 */

export interface StorageProvider {
  readonly enabled: boolean;
  upload(file: File, purpose: 'profile' | 'chat'): Promise<string>;
  remove(keys: string[]): Promise<void>;
}

export const storage: StorageProvider = {
  enabled: false,
  async upload() {
    throw new Error('Media uploads are currently disabled.');
  },
  async remove() {
    // No-op while storage is disabled
  },
};
