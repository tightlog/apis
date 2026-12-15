export interface KeyEscrowRepository {
  setKeyEscrow(userId: string, ciphertext: string | null): Promise<void>;
}
