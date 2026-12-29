import { Directory, Paths } from 'expo-file-system';

/** Remove only the image reader's known storage directory, including partial PNGs. */
export function removeDownloadedMushafImages(): void {
  try {
    const directory = new Directory(Paths.document, 'mushaf-png-cca352724b9f');
    if (directory.exists) directory.delete();
  } catch (error) {
    // A storage failure must never prevent opening the local text reader.
    console.warn('[readerMigration] Could not remove obsolete page images', error);
  }
}
