/** Copies a finished backup off the machine, such as to a bucket (features/buckets). Safe to repeat for one file. */
export type UploadBackup = (backup: { name: string; path: string }) => Promise<void>
