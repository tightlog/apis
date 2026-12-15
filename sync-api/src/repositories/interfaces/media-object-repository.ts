export interface MediaObjectInput {
  basename: string;
  bytes: number;
  contentType: string;
}

export interface MediaUsage {
  bytes: number;
  objects: number;
}

export interface MediaQuota {
  maxBytes: number;
  maxObjects: number;
}

export interface SweptMediaObject {
  userId: string;
  basename: string;
  bytes: number;
  contentType: string;
  createdAt: string;
  committed: number;
}

export interface MediaObjectRepository {
  mediaUsage(userId: string): Promise<MediaUsage>;
  upsertMediaObject(userId: string, object: MediaObjectInput): Promise<void>;
  listExistingMediaBasenames(
    userId: string,
    basenames: string[],
  ): Promise<Set<string>>;
  hasMediaObject(userId: string, basename: string): Promise<boolean>;
  reserveMediaObject(
    userId: string,
    object: MediaObjectInput,
    quota: MediaQuota,
  ): Promise<boolean>;
  releaseMediaReservation(userId: string, basename: string): Promise<void>;
  deleteUnreferencedMedia(
    createdBefore: string,
    limit: number,
  ): Promise<SweptMediaObject[]>;
  restoreMediaObjects(objects: SweptMediaObject[]): Promise<void>;
  listOrphanedMediaBasenames(
    userId: string,
    candidates: string[],
  ): Promise<string[]>;
  deleteMediaObjects(userId: string, basenames: string[]): Promise<void>;
}
