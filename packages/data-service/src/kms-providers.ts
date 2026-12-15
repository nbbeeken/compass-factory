import type { AutoEncryptionOptions, KMSProviders } from 'mongodb';

export function configuredKMSProviders(
  autoEncryption?: AutoEncryptionOptions
): (keyof KMSProviders)[] {
  const kmsProviders: KMSProviders = autoEncryption?.kmsProviders ?? {};
  return (Object.keys(kmsProviders) as (keyof KMSProviders)[]).filter(
    (kmsProviderName) =>
      Object.values(kmsProviders[kmsProviderName] ?? {}).filter(Boolean)
        .length > 0
  );
}
